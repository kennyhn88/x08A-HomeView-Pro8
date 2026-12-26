package dev.pro8.homeview.direct;

import org.json.*;
import java.io.*;
import java.net.*;

/** GenTV (Elaine-Lynn/GenTV, MIT) online wallpaper feed, proxied locally
 *  because api.gentv.app sends no CORS headers. List and images are
 *  cached on device so a network failure keeps the last good copy. */
final class LocalGenTVWallpapers {
    private static final String FEED="https://api.gentv.app/tv/wallpaper";
    private final File dir;
    LocalGenTVWallpapers(android.content.Context c){dir=new File(c.getFilesDir(),"gentv-wallpapers");dir.mkdirs();}
    private byte[] fetch(String url,int max)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(6000);c.setReadTimeout(10000);c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent","HomeView/327 (GenTV wallpaper)");
        try{if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
            try(InputStream in=c.getInputStream()){return NetEaseClient.read(in,max);}}
        finally{c.disconnect();}
    }
    synchronized JSONObject list()throws Exception{
        File cache=new File(dir,"feed.json");String text=null;
        try{text=new String(fetch(FEED,256*1024),"UTF-8");
            try(FileOutputStream o=new FileOutputStream(cache)){o.write(text.getBytes("UTF-8"));}}
        catch(Exception e){if(cache.exists())text=new String(java.nio.file.Files.readAllBytes(cache.toPath()),"UTF-8");else throw e;}
        JSONArray src=new JSONObject(text).optJSONArray("wallpapers"),out=new JSONArray();
        if(src!=null)for(int i=0;i<src.length()&&out.length()<24;i++){
            JSONObject w=src.optJSONObject(i);if(w==null)continue;
            String url=w.optString("url"),name=url.replaceAll("^.*/","").replaceAll("\\?.*$","");
            if(!url.startsWith("https://api.gentv.app/tv/wallpapers/")||!name.matches("[a-z0-9-]+\\.jpg"))continue;
            out.put(NetEaseClient.obj("title",w.optString("title","在线壁纸"),"name",name,
                "url","/api/hv/gentv-wallpaper-image?name="+name));
        }
        return NetEaseClient.obj("ok",true,"wallpapers",out,"source","Elaine-Lynn/GenTV");
    }
    synchronized byte[] image(String name)throws Exception{
        if(name==null||!name.matches("[a-z0-9-]+\\.jpg"))throw new IllegalArgumentException("壁纸无效");
        File cache=new File(dir,name);
        if(cache.exists()&&cache.length()>0)return java.nio.file.Files.readAllBytes(cache.toPath());
        byte[] b=fetch("https://api.gentv.app/tv/wallpapers/"+name,4*1024*1024);
        if(b.length<3||(b[0]&255)!=255||(b[1]&255)!=216)throw new IOException("壁纸图片无效");
        try(FileOutputStream o=new FileOutputStream(cache)){o.write(b);}
        return b;
    }
}
