#!/bin/bash
# Manual phone-test build (Gradle daemon cannot run in this sandbox).
# Deps pre-fetched with curl into /tmp/phone-deps (jitpack AARs + maven jars + kotlinc).
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEPS=${PHONE_DEPS:-$ROOT/.cache/phone-deps}
WORK=/tmp/phone-build-work
SDK="$HOME/Android/sdk"
BT="$SDK/build-tools/35.0.0"
AJAR="$SDK/platforms/android-37.0/android.jar"
export JAVA_HOME="$HOME/jdk17"
JAVAC="$JAVA_HOME/bin/javac"; JAVA="$JAVA_HOME/bin/java"
rm -rf "$WORK"; mkdir -p "$WORK"/{aar,res,gen,classes,dex,assets,lib}
for a in core media-rtc wakeword; do
  mkdir -p "$WORK/aar/$a"; (cd "$WORK/aar/$a" && unzip -qo "$DEPS/$a-v0.1.0.aar")
  cp -r "$WORK/aar/$a/assets/"* "$WORK/assets/" 2>/dev/null || true
  if [ -d "$WORK/aar/$a/jni" ]; then cp -r "$WORK/aar/$a/jni/"* "$WORK/lib/"; fi
done
cp -r "$ROOT/android-launcher/res/"* "$WORK/res/"
cp -r "$ROOT/phone-test/app/src/main/res/"* "$WORK/res/"
"$BT/aapt2" compile --dir "$WORK/res" -o "$WORK/res.zip"
"$BT/aapt2" link --auto-add-overlay --custom-package jp.nuits.echomuse \
  --manifest "$ROOT/phone-test/app/src/main/AndroidManifest.xml" \
  -I "$AJAR" -R "$WORK/res.zip" --java "$WORK/gen" -o "$WORK/unsigned.apk"
mkdir -p "$WORK/gen/jp/nuits/echomuse"
cat > "$WORK/gen/jp/nuits/echomuse/BuildConfig.java" <<'EOF'
package jp.nuits.echomuse;
public final class BuildConfig {
  public static final boolean DEBUG = true;
  public static final String APPLICATION_ID = "io.github.kenny.homeview";
  public static final String BUILD_TYPE = "debug";
  public static final int VERSION_CODE = 344;
  public static final String VERSION_NAME = "0.1.6-phone344";
  public static final String MUSE_GADGET_SDK_VERSION = "v0.1.0";
}
EOF
CP="$AJAR:$WORK/aar/core/classes.jar:$WORK/aar/media-rtc/classes.jar:$WORK/aar/wakeword/classes.jar:$DEPS/kotlin-stdlib-2.2.10.jar:$DEPS/kotlinx-coroutines-core-jvm-1.11.0.jar:$DEPS/kotlinx-coroutines-android-1.11.0.jar:$DEPS/annotations-13.0.jar"
"$JAVAC" -encoding UTF-8 -cp "$AJAR" -d "$WORK/classes" $(find "$WORK/gen" -name '*.java')
export JAVA_HOME="$HOME/jdk17"; export PATH="$JAVA_HOME/bin:$PATH"
"$DEPS/kotlinc/bin/kotlinc" -jvm-target 17 -cp "$CP:$WORK/classes" -d "$WORK/classes" \
  $(find "$ROOT/phone-test/app/src/main/java" -name '*.kt') "$ROOT/phone-test/patches/AndroidSetupNetwork.kt"
export JAVA_HOME="$HOME/jdk17"
"$JAVAC" -encoding UTF-8 --release 8 -cp "$AJAR:$ROOT/.cache/zxing-core-3.5.3.jar:$WORK/classes" -d "$WORK/classes" \
  $(find "$ROOT/android-launcher/src" -name '*.java')
cp "$WORK/aar/core/classes.jar" "$WORK/core-patched.jar"
zip -q -d "$WORK/core-patched.jar" "jp/nuits/muse/ble/AndroidSetupNetwork.class" || true
"$BT/d8" --min-api 29 --lib "$AJAR" --output "$WORK/dex" \
  $(find "$WORK/classes" -name '*.class') \
  "$WORK/core-patched.jar" "$WORK/aar/media-rtc/classes.jar" "$WORK/aar/wakeword/classes.jar" \
  "$DEPS/kotlin-stdlib-2.2.10.jar" "$DEPS/kotlinx-coroutines-core-jvm-1.11.0.jar" \
  "$DEPS/kotlinx-coroutines-android-1.11.0.jar" "$ROOT/.cache/zxing-core-3.5.3.jar" \
  "$DEPS/bcprov-jdk18on-1.87.jar" "$DEPS/okhttp-4.12.0.jar" "$DEPS/okio-jvm-3.6.0.jar"
cp -r "$ROOT/android-launcher/assets/"* "$WORK/assets/"
cp -r "$ROOT/frame" "$WORK/assets/frame"
mkdir -p "$WORK/assets/licenses"; cp -r "$ROOT/android-launcher/third_party/"* "$WORK/assets/licenses/" 2>/dev/null || true
cp -r "$ROOT/android-launcher/lib/"* "$WORK/lib/"
# v315: wakeword/opus .so built with NDK target API30 but use only
# pre-API28 libc symbols; patch .note.android.ident 30->29 so the
# Android 10 loader accepts them (Hey Muse wake on Xiaojingling).
python3 - "$WORK/lib" <<'PYEOF'
import pathlib,sys
for so in pathlib.Path(sys.argv[1]).rglob('libmuse_*.so'):
    b=bytearray(so.read_bytes()); i=b.find(b'Android\x00')
    # note desc starts after name; ident int is first desc word
    j=b.find(bytes([30,0,0,0])+b'r28c')
    if j>=0: b[j]=29; so.write_bytes(bytes(b)); print('patched ident',so)
PYEOF
python3 - "$WORK" <<'PY'
import sys, zipfile, pathlib
work = pathlib.Path(sys.argv[1])
with zipfile.ZipFile(work/"unsigned.apk", "a", compression=zipfile.ZIP_DEFLATED) as z:
    for tree, prefix in [(work/"assets","assets"), (work/"lib","lib")]:
        for f in sorted(tree.rglob("*")):
            if f.is_file() and not f.is_symlink():
                z.write(f, prefix+"/"+str(f.relative_to(tree)))
    for dex in sorted((work/"dex").glob("*.dex")):
        z.write(dex, dex.name)
PY
"$BT/zipalign" -f -P 16 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
OUT="$ROOT/dist/homeview-v344-phone-test.apk"
"$BT/apksigner" sign --ks "$ROOT/dist/hv-debug.jks" --ks-key-alias debug \
  --ks-pass pass:android --key-pass pass:android --out "$OUT" "$WORK/aligned.apk"
"$BT/apksigner" verify --print-certs "$OUT" | head -3
"$BT/aapt2" dump badging "$OUT" | head -5
ls -la "$OUT"; sha256sum "$OUT"
unzip -l "$OUT" | grep -E "libmuse|classes.*dex" 
