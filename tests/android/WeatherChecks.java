package dev.pro8.homeview.direct;

import android.content.Context;
import org.json.*;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

/** Runs against the Android framework in a separate, disposable test application. */
public final class WeatherChecks {
    static final JSONArray checks=new JSONArray();
    static void check(boolean value,String name){if(!value)throw new AssertionError(name);checks.put(name);}
    static JSONObject read(Context c,String name)throws Exception{try(InputStream in=c.getAssets().open(name)){ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)out.write(b,0,n);return new JSONObject(out.toString("UTF-8"));}}
    static JSONObject clone(JSONObject o)throws Exception{return new JSONObject(o.toString());}
    static int minutes(String clock){return Integer.parseInt(clock.substring(0,2))*60+Integer.parseInt(clock.substring(3,5));}
    static JSONObject await(LocalWeather w)throws Exception{long end=System.currentTimeMillis()+10000;while(System.currentTimeMillis()<end){JSONObject d=w.state();if(!d.optBoolean("loading"))return d;Thread.sleep(20);}throw new AssertionError("Weather worker did not finish");}
    static JSONObject loc()throws Exception{return new JSONObject().put("name","长春市").put("admin1","吉林省").put("admin2","长春市").put("country","中国").put("timezone","Asia/Shanghai").put("latitude",43.816996).put("longitude",125.323643).put("adcode","220100");}
    static JSONObject openMeteoFixture()throws Exception{return new JSONObject("{\"current\":{\"time\":\"2026-01-01T10:00\",\"temperature_2m\":-1.2,\"relative_humidity_2m\":50,\"apparent_temperature\":-6.0,\"weather_code\":71,\"wind_speed_10m\":14.0,\"is_day\":1},"
        +"\"hourly\":{\"time\":[\"2026-01-01T09:00\",\"2026-01-01T10:00\",\"2026-01-01T11:00\"],\"temperature_2m\":[-1.5,-1.2,-0.5],\"weather_code\":[71,71,2],\"precipitation_probability\":[70,60,20],\"wind_speed_10m\":[12.0,14.0,10.0],\"visibility\":[8000,9500,12000],\"is_day\":[1,1,1],\"uv_index\":[0.5,0.8,1.0]},"
        +"\"daily\":{\"time\":[\"2026-01-01\",\"2026-01-02\"],\"weather_code\":[71,0],\"temperature_2m_max\":[1.0,2.0],\"temperature_2m_min\":[-10.0,-12.0],\"precipitation_probability_max\":[60,10],\"wind_speed_10m_max\":[20.0,15.0],\"uv_index_max\":[1.5,2.0],\"sunrise\":[\"2026-01-01T07:13\",\"2026-01-02T07:13\"],\"sunset\":[\"2026-01-01T16:12\",\"2026-01-02T16:13\"]}}");}
    static JSONObject openMeteoAirFixture()throws Exception{return new JSONObject("{\"current\":{\"time\":\"2026-01-01T10:00\",\"pm2_5\":55,\"pm10\":80,\"ozone\":60,\"nitrogen_dioxide\":30,\"sulphur_dioxide\":10,\"carbon_monoxide\":800,\"us_aqi\":90}}");}
    public static JSONObject run(Context c)throws Exception{
        JSONObject u=read(c,"weather-uapi.json"),v=read(c,"weather-vsaa.json"),loc=loc();
        SimpleDateFormat date=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US);date.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));long now=date.parse("2026-01-01 10:00").getTime();
        JSONObject primary=WeatherProviders.uapi(u,loc,now),weather=primary.getJSONObject("weather");
        check(weather.getDouble("temp_f")==0,"zero temperature is preserved");
        check(weather.getInt("code")==71,"snow maps to weather condition");
        check(weather.isNull("wind_mph")&&weather.getString("wind_level").equals("4级"),"wind force is not invented as speed");
        check(weather.getString("sunset").equals("2026-01-01T16:08"),"sunset includes local date");
        check(weather.getJSONArray("hours24").length()==1&&weather.getJSONArray("hours24").getJSONObject(0).getInt("precip_pct")==0,"hourly forecast and zero probability survive");
        check(primary.getJSONObject("aqi").getInt("value")==46&&primary.getJSONObject("aqi").getString("standard").equals("CN"),"air quality uses Chinese standard");
        JSONObject missing=clone(u);missing.remove("aqi");missing.remove("humidity");missing.remove("visibility");
        JSONObject empty=WeatherProviders.uapi(missing,loc,now);check(empty.isNull("aqi")&&empty.getJSONObject("weather").isNull("humidity"),"missing observations remain empty");
        JSONObject foreign=clone(u);foreign.put("province","黑龙江省");boolean rejected=false;try{WeatherProviders.uapi(foreign,loc,now);}catch(Exception expected){rejected=true;}check(rejected,"wrong province rejected");
        foreign=clone(u);foreign.put("adcode","220200");rejected=false;try{WeatherProviders.uapi(foreign,loc,now);}catch(Exception expected){rejected=true;}check(rejected,"wrong district code rejected");
        check(weather.getJSONArray("hours24").getJSONObject(0).getInt("is_day")==1,"hourly icons respect local sunrise and sunset");
        JSONObject fallback=WeatherProviders.fetch(loc,now,(url,timeout)->{if(url.contains("uapis.cn"))throw new java.net.SocketTimeoutException();return clone(v);});
        check(fallback.getString("source").equals("万象数据")&&fallback.getBoolean("fallback"),"timeout automatically selects live backup adapter");
        check(Math.abs(fallback.getJSONObject("weather").getDouble("wind_mph")-13.68)<.001,"backup wind metres per second converts to kilometres per hour");
        check(fallback.getJSONObject("weather").getJSONArray("hours24").length()==0&&fallback.isNull("aqi"),"backup omissions stay empty");
        JSONObject backupWeather=fallback.getJSONObject("weather"),backupDay=backupWeather.getJSONArray("days").getJSONObject(0);
        check(backupWeather.getString("sunrise").equals("2026-01-01T07:13")&&backupWeather.getString("sunset").equals("2026-01-01T16:12"),"backup sunrise and sunset are computed locally");
        check(backupDay.getString("sunrise").equals(backupWeather.getString("sunrise"))&&backupDay.getString("sunset").equals(backupWeather.getString("sunset")),"backup forecast days carry computed sunrise and sunset");
        JSONObject merged=WeatherProviders.mergePrimaryGaps(clone(fallback),clone(primary).put("primary_at",now),now);
        check(!merged.isNull("aqi")&&merged.getJSONObject("aqi").getInt("value")==46,"backup gaps fill AQI from recent primary");
        check(merged.getJSONObject("weather").opt("hi_f")instanceof Number,"backup gaps fill today's high from recent primary");
        JSONObject expired=WeatherProviders.mergePrimaryGaps(clone(fallback),clone(primary).put("primary_at",now-13*3600000L),now);
        check(expired.isNull("aqi"),"stale primary gaps are not resurrected");
        JSONObject filledBackup=WeatherProviders.fetch(loc,now,(url,timeout)->{
            if(url.contains("uapis.cn"))throw new java.net.SocketTimeoutException();
            if(url.contains("air-quality-api.open-meteo.com"))return openMeteoAirFixture();
            if(url.contains("api.open-meteo.com"))return openMeteoFixture();
            return clone(v);});
        JSONObject filledWeather=filledBackup.getJSONObject("weather");
        check(filledBackup.getString("source").equals("万象数据")&&filledBackup.getJSONObject("aqi").getInt("value")==75
            &&filledBackup.getJSONObject("aqi").getString("standard").equals("CN")&&filledBackup.getJSONObject("aqi").getString("category").equals("良"),
            "backup AQI gap fills with Chinese-standard estimate");
        check(filledWeather.getDouble("uv_index")==1.5&&filledWeather.getInt("precip_pct")==60&&filledWeather.getDouble("visibility_km")==9.5
            &&filledWeather.getJSONArray("hours24").length()==2&&filledWeather.getJSONArray("hourly").length()==3,
            "backup uv, precipitation, visibility and hourly gaps fill from Open-Meteo");
        check(filledWeather.getDouble("temp_f")==-0.8&&filledWeather.getInt("code")==2&&filledWeather.getInt("humidity")==52
            &&Math.abs(filledWeather.getDouble("wind_mph")-13.68)<.001&&filledWeather.getDouble("hi_f")==0&&filledWeather.getDouble("lo_f")==-11,
            "Open-Meteo fill never overwrites live backup values");
        JSONObject filledDay=filledWeather.getJSONArray("days").getJSONObject(0);
        check(filledDay.getInt("precip_pct")==60&&filledDay.getDouble("wind_mph")==20&&filledDay.getDouble("hi_f")==0,
            "backup forecast day gaps fill without overwriting the day high");
        JSONObject unfilled=WeatherProviders.fetch(loc,now,(url,timeout)->{
            if(url.contains("uapis.cn")||url.contains("open-meteo.com"))throw new java.net.SocketTimeoutException();
            return clone(v);});
        check(unfilled.getString("source").equals("万象数据")&&unfilled.isNull("aqi")
            &&unfilled.getJSONObject("weather").getJSONArray("hours24").length()==0
            &&unfilled.getJSONObject("weather").getDouble("temp_f")==-0.8,
            "Open-Meteo failure returns the backup result untouched");
        JSONObject third=WeatherProviders.fetch(loc,now,(url,timeout)->{
            if(url.contains("air-quality-api.open-meteo.com"))return openMeteoAirFixture();
            if(url.contains("api.open-meteo.com"))return openMeteoFixture();
            throw new java.net.SocketTimeoutException();});
        JSONObject thirdWeather=third.getJSONObject("weather");
        check(third.getString("source").equals("Open-Meteo")&&third.getBoolean("fallback")
            &&thirdWeather.getDouble("temp_f")==-1.2&&thirdWeather.getInt("code")==71&&thirdWeather.getDouble("hi_f")==1
            &&thirdWeather.getJSONArray("days").length()==2&&thirdWeather.getJSONArray("hours24").length()==2
            &&third.getJSONObject("aqi").getInt("value")==75,
            "Open-Meteo alone forms a complete third-source fallback");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",35).put("pm10",10))).getInt("value")==50,"HJ 633 PM2.5 breakpoint 35 is IAQI 50");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",75).put("pm10",10))).getInt("value")==100,"HJ 633 PM2.5 breakpoint 75 is IAQI 100");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",115).put("pm10",10))).getInt("value")==150,"HJ 633 PM2.5 breakpoint 115 is IAQI 150");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",55).put("pm10",80))).getInt("value")==75,"HJ 633 interpolates between breakpoints");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",10).put("pm10",150))).getInt("value")==100,"HJ 633 PM10 breakpoint 150 is IAQI 100");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",10).put("ozone",200))).getInt("value")==100,"HJ 633 ozone 1-hour breakpoint 200 is IAQI 100");
        check(((JSONObject)WeatherProviders.chinaAqi(new JSONObject().put("pm2_5",600).put("pm10",700))).getInt("value")==500,"HJ 633 AQI caps at 500");
        check(WeatherProviders.chinaAqi(new JSONObject().put("ozone",60))==JSONObject.NULL,"AQI estimate requires a particulate reading");
        check(WeatherProviders.chinaAqi(null)==JSONObject.NULL,"missing air quality stays empty");
        String[] loudi=WeatherProviders.computedSun(clone(loc).put("latitude",27.70).put("longitude",112.00),"2026-12-21");
        String[] beijing=WeatherProviders.computedSun(clone(loc).put("latitude",39.90).put("longitude",116.40),"2026-12-21");
        check(loudi!=null&&Math.abs(minutes(loudi[1])-minutes("17:42"))<=3,"computed Loudi sunset matches UAPI within minutes");
        check(beijing!=null&&Math.abs(minutes(beijing[1])-minutes("16:54"))<=3,"computed Beijing sunset matches UAPI within minutes");
        JSONObject noSunset=clone(u);noSunset.getJSONArray("forecast").getJSONObject(0).remove("sunset");
        JSONObject filled=WeatherProviders.uapi(noSunset,loc,now).getJSONObject("weather");
        check(filled.getString("sunset").equals("2026-01-01T16:12")&&filled.getString("sunrise").equals("2026-01-01T06:42"),"missing primary sunset is computed without overwriting sunrise");
        JSONObject noLatitude=clone(loc);noLatitude.remove("latitude");
        check(WeatherProviders.computedSun(noLatitude,"2026-12-21")==null,"missing coordinates keep sunrise and sunset empty");
        check(WeatherProviders.computedSun(clone(loc).put("timezone","Not/AZone"),"2026-12-21")==null,"unknown timezone keeps sunrise and sunset empty");
        JSONObject noCoordinateLoc=clone(loc);noCoordinateLoc.remove("latitude");noCoordinateLoc.remove("longitude");
        JSONObject noCoords=WeatherProviders.vsaa(clone(v),noCoordinateLoc,now);
        check(noCoords.getJSONObject("weather").isNull("sunrise")&&noCoords.getJSONObject("weather").isNull("sunset")&&noCoords.isNull("aqi"),"backup without coordinates stays empty instead of failing");
        JSONObject broken=clone(u);broken.put("temperature",JSONObject.NULL);
        check(WeatherProviders.fetch(loc,now,(url,timeout)->url.contains("uapis.cn")?clone(broken):clone(v)).getBoolean("fallback"),"invalid primary response selects backup");
        AtomicInteger calls=new AtomicInteger();AtomicLong clock=new AtomicLong(now);AtomicBoolean offline=new AtomicBoolean(false);
        File directory=new File(c.getFilesDir(),"cache-check");directory.mkdirs();
        LocalWeather.Fetcher fetch=(url,timeout)->{calls.incrementAndGet();if(offline.get())throw new IOException("simulated offline");return clone(u);};
        LocalWeather repo=new LocalWeather(directory,fetch,clock::get);repo.change(loc);
        check(await(repo).getString("source").equals("UAPI"),"default source is UAPI");int firstCalls=calls.get();repo.state();repo.state();check(calls.get()==firstCalls,"fresh cache prevents duplicate network calls");
        repo.refresh();await(repo);check(calls.get()==firstCalls+1,"manual refresh updates fresh weather");repo.close();
        offline.set(true);repo=new LocalWeather(directory,fetch,clock::get);check(repo.state().getJSONObject("weather").getDouble("temp_f")==0&&calls.get()==firstCalls+1,"disk cache survives application restart");
        clock.addAndGet(16*60000);JSONObject stale=await(repo);check(stale.getBoolean("cached")&&stale.getBoolean("stale")&&stale.getJSONObject("weather").getDouble("temp_f")==0,"both sources failing retains stale cache");
        int failures=calls.get();repo.state();repo.state();check(calls.get()==failures,"failure cooldown prevents polling request storm");
        clock.addAndGet(60001);offline.set(false);check(!await(repo).getBoolean("stale"),"weather automatically recovers after cooldown");repo.close();
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);File race=new File(c.getFilesDir(),"race-check");race.mkdirs();
        repo=new LocalWeather(race,(url,timeout)->{if(url.contains("220100")){entered.countDown();release.await(3,TimeUnit.SECONDS);return clone(u);}JSONObject next=clone(u);next.put("province","上海市").put("city","上海市").put("adcode","310000");return next;},()->now);
        repo.change(loc);long start=System.nanoTime();repo.state();check(TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start)<200,"slow network does not block weather reads");entered.await(3,TimeUnit.SECONDS);
        JSONObject next=clone(loc).put("name","上海市").put("admin1","上海市").put("adcode","310000").put("latitude",31.22222).put("longitude",121.45806);repo.change(next);check(repo.state().isNull("weather"),"switching city cannot show previous city cache");release.countDown();check(await(repo).getString("city").equals("上海市"),"late old-city result cannot overwrite selected city");repo.close();
        CitySearch rules=new CitySearch(c.getAssets().open("frame/hv/weather/provinces.tsv"));JSONObject districts=read(c,"district-uapi.json");
        JSONArray cities=WeatherCities.search("吉林省长春市",rules,url->clone(districts));check(cities.length()==1&&cities.getJSONObject(0).getString("adcode").equals("220100"),"domestic search keeps city code and removes homonym towns");
        // Actual requests run on the Pro8 network, without credentials or proxying the computer.
        long liveStart=System.currentTimeMillis();JSONObject liveRaw=LocalWeather.get(WeatherProviders.uapiUrl(loc),6000);JSONObject live=WeatherProviders.uapi(liveRaw,loc,System.currentTimeMillis());
        check(live.getString("source").equals("UAPI"),"Pro8 directly reaches UAPI");
        JSONObject liveBackup=WeatherProviders.fetch(loc,System.currentTimeMillis(),(url,timeout)->{if(url.contains("uapis.cn"))throw new java.net.SocketTimeoutException("intentional primary outage");return LocalWeather.get(url,timeout);});
        check(liveBackup.getString("source").equals("万象数据"),"Pro8 reaches backup during simulated primary outage");
        return new JSONObject().put("ok",true).put("checks",checks).put("count",checks.length()).put("live_ms",System.currentTimeMillis()-liveStart)
            .put("uapi_temperature",live.getJSONObject("weather").get("temp_f")).put("backup_temperature",liveBackup.getJSONObject("weather").get("temp_f"));
    }
}
