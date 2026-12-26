package dev.pro8.homeview.direct;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.ComponentName;
import android.os.BatteryManager;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.content.pm.ResolveInfo;
import android.os.StatFs;
import android.provider.Settings;
import android.view.WindowManager;
import android.graphics.Point;
import android.util.DisplayMetrics;
import org.json.JSONObject;

/** Read-only launcher state. Never changes HOME selection or component enabled states. */
final class LocalLauncherStatus {
    static JSONObject state(Context context)throws Exception{
        PackageManager pm=context.getPackageManager();
        ResolveInfo selected=pm.resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),PackageManager.MATCH_DEFAULT_ONLY);
        boolean chosen=selected!=null&&selected.activityInfo!=null&&context.getPackageName().equals(selected.activityInfo.packageName);
        PackageInfo info=pm.getPackageInfo(context.getPackageName(),0);
        boolean boot=false;try{boot=pm.getReceiverInfo(new ComponentName(context,BootReceiver.class),PackageManager.MATCH_DISABLED_COMPONENTS).enabled;}catch(Exception ignored){}
        int dw=0,dh=0;
        try{WindowManager wm=(WindowManager)context.getSystemService(Context.WINDOW_SERVICE);Point pt=new Point();wm.getDefaultDisplay().getRealSize(pt);dw=pt.x;dh=pt.y;}catch(Exception ignored){}
        if(dw<=0||dh<=0){try{DisplayMetrics dm=context.getResources().getDisplayMetrics();dw=dm.widthPixels;dh=dm.heightPixels;}catch(Exception ignored){}}
        // HomeView runs landscape; report long x short (Xiaojingling 2000x1200)
        int displayW=Math.max(dw,dh),displayH=Math.min(dw,dh);
        int batteryLevel=-1;boolean batteryCharging=false;
        try{Intent battery=context.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if(battery!=null){int level=battery.getIntExtra(BatteryManager.EXTRA_LEVEL,-1),scale=battery.getIntExtra(BatteryManager.EXTRA_SCALE,-1);
                if(level>=0&&scale>0)batteryLevel=Math.round(level*100f/scale);
                int status=battery.getIntExtra(BatteryManager.EXTRA_STATUS,-1),plugged=battery.getIntExtra(BatteryManager.EXTRA_PLUGGED,0);
                batteryCharging=status==BatteryManager.BATTERY_STATUS_CHARGING||status==BatteryManager.BATTERY_STATUS_FULL||plugged!=0;}
        }catch(Exception ignored){}
        return NetEaseClient.obj("battery_level",batteryLevel,"battery_charging",batteryCharging,"display_width",displayW,"display_height",displayH,"ok",true,"default_home",chosen,"boot_receiver_enabled",boot,"version",info.versionCode,"version_name",info.versionName,"free_bytes",new StatFs(context.getFilesDir().getPath()).getAvailableBytes(),"home_settings_available",homeSettings(context)!=null,"guard_enabled",HomeGuard.enabled(context),"guard_accessibility",HomeGuard.accessibilityEnabled(context),"guard_overlay",HomeGuard.overlayGranted(context),"system_settings_available",new Intent(Settings.ACTION_SETTINGS).resolveActivity(pm)!=null,"input_method",LocalInputMethod.state(context));
    }
    static Intent homeSettings(Context context){
        for(String action:new String[]{Settings.ACTION_HOME_SETTINGS,Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS,Settings.ACTION_SETTINGS}){
            Intent intent=new Intent(action);if(intent.resolveActivity(context.getPackageManager())!=null)return intent;
        }
        return null;
    }
}
