package dev.pro8.homeview.direct;

import org.json.*;
import java.io.IOException;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.*;

/** Provider adapters keep units, missing fields and location identity explicit. */
final class WeatherProviders {
    interface Fetch { JSONObject get(String url,int timeout)throws Exception; }
    static JSONObject fetch(JSONObject loc,long now,Fetch fetch)throws Exception{
        // Timeouts are total deadlines (connect+TLS+read); UAPI alone takes 1.5-3s, so phone
        // networks need real headroom or every refresh silently lands on the backup source.
        try{return uapi(fetch.get(uapiUrl(loc),10000),loc,now);}
        catch(Exception first){
            try{Thread.sleep(800);}catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw interrupted;}
            try{return uapi(fetch.get(uapiUrl(loc),12000),loc,now);}
            catch(Exception second){
                try{return fillFromOpenMeteo(vsaa(fetch.get(backupUrl(loc),8000),loc,now),loc,now,fetch);}
                catch(Exception backup){return openMeteo(loc,now,fetch);}
            }
        }
    }
    /** Backup data lacks fields the primary had (today's high, AQI). Fill only the gaps from the
        last primary result for the same city when it is recent, keeping backup's live values. */
    static JSONObject mergePrimaryGaps(JSONObject fresh,JSONObject previous,long now)throws Exception{
        if(fresh==null||previous==null||!fresh.optBoolean("fallback"))return fresh;
        if(!fresh.optString("location_key").equals(previous.optString("location_key")))return fresh;
        // Age is measured from the last real primary fetch, so merged gaps cannot renew themselves.
        long fetched=previous.optLong("primary_at",previous.optBoolean("fallback")?0:previous.optLong("fetched_at"));
        if(fetched<=0||now-fetched>12*3600000L||fetched-now>600000)return fresh;
        fresh.put("primary_at",fetched);
        JSONObject weather=fresh.optJSONObject("weather"),old=previous.optJSONObject("weather");
        if(weather!=null&&old!=null){
            if(!(weather.opt("hi_f")instanceof Number)&&old.opt("hi_f")instanceof Number)weather.put("hi_f",old.get("hi_f"));
            if(!(weather.opt("lo_f")instanceof Number)&&old.opt("lo_f")instanceof Number)weather.put("lo_f",old.get("lo_f"));
        }
        if(fresh.isNull("aqi")&&!previous.isNull("aqi"))fresh.put("aqi",previous.get("aqi"));
        return fresh;
    }
    static String uapiUrl(JSONObject loc)throws Exception{
        String code=loc.optString("adcode"),query=code.matches("[0-9]{6}")?"adcode="+code:"city="+encode(qualified(loc));
        return "https://uapis.cn/api/v1/misc/weather?"+query+"&extended=true&forecast=true&hourly=true";
    }
    static String backupUrl(JSONObject loc)throws Exception{
        return "https://api.vsaa.cn/api/weather/index.php?city="+encode(loc.getString("name").replaceFirst("市$",""))+"&days=7&type=zytq";
    }
    private static String encode(String value)throws Exception{return URLEncoder.encode(value,"UTF-8");}
    private static String qualified(JSONObject loc){String province=loc.optString("admin1"),name=loc.optString("name");return name.startsWith(province)?name:province+name;}
    private static String shortName(String s){return s.trim().replaceFirst("(?:维吾尔自治区|壮族自治区|回族自治区|自治区|特别行政区|[市省])$","");}
    private static void verify(JSONObject loc,String province,String city,String code)throws Exception{
        String expected=loc.optString("adcode"),admin=loc.optString("admin1");
        if(!admin.isEmpty()&&!shortName(admin).equals(shortName(province)))throw new IOException("Weather province mismatch");
        if(!expected.isEmpty()&&!code.isEmpty()){
            if(!expected.equals(code))throw new IOException("Weather district mismatch");return;
        }
        if(!shortName(loc.optString("name")).equalsIgnoreCase(shortName(city)))throw new IOException("Weather city mismatch");
    }
    static JSONObject uapi(JSONObject raw,JSONObject loc,long now)throws Exception{
        verify(loc,raw.optString("province"),raw.optString("district").isEmpty()?raw.optString("city"):raw.optString("district"),raw.optString("adcode"));
        requireTemperature(raw,"temperature");
        JSONArray days=new JSONArray(),hours=new JSONArray(),sourceDays=raw.optJSONArray("forecast"),sourceHours=raw.optJSONArray("hourly_forecast");
        if(sourceDays!=null)for(int i=0;i<Math.min(10,sourceDays.length());i++){
            JSONObject d=sourceDays.optJSONObject(i);if(d==null||!date(d.optString("date")))continue;
            String date=d.getString("date");Object rise=solar(date,d.optString("sunrise")),set=solar(date,d.optString("sunset"));
            if(rise==JSONObject.NULL||set==JSONObject.NULL){String[] computed=computedSun(loc,date);if(computed!=null){if(rise==JSONObject.NULL)rise=date+"T"+computed[0];if(set==JSONObject.NULL)set=date+"T"+computed[1];}}
            days.put(new JSONObject().put("date",date).put("code",condition(d.optString("weather_day"))).put("hi_f",num(d,"temp_max")).put("lo_f",num(d,"temp_min"))
                .put("precip_pct",percentage(d,"precipitation_probability","pop")).put("wind_mph",num(d,"wind_speed"))
                .put("sunrise",rise).put("sunset",set));
        }
        if(sourceHours!=null)for(int i=0;i<Math.min(240,sourceHours.length());i++){
            JSONObject h=sourceHours.optJSONObject(i);if(h==null)continue;String t=h.optString("time").replace(' ','T');if(!t.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?"))continue;
            hours.put(new JSONObject().put("t",t).put("temp_f",num(h,"temperature")).put("code",condition(h.optString("weather"))).put("precip_pct",percentage(h,"precipitation_probability","pop"))
                .put("wind_mph",num(h,"wind_speed")).put("is_day",daylight(days,t)));
        }
        JSONObject today=today(days,loc,now),weather=new JSONObject().put("temp_f",num(raw,"temperature")).put("feels_f",num(raw,"feels_like")).put("humidity",bounded(raw,"humidity",0,100))
            .put("code",condition(raw.optString("weather"))).put("wind_mph",num(raw,"wind_speed")).put("wind_level",raw.optString("wind_power"))
            .put("hi_f",num(raw,"temp_max") instanceof Number?num(raw,"temp_max"):today.opt("hi_f")).put("lo_f",num(raw,"temp_min") instanceof Number?num(raw,"temp_min"):today.opt("lo_f"))
            .put("sunrise",today.opt("sunrise")).put("sunset",today.opt("sunset")).put("precip_pct",percentage(raw,"precipitation_probability","pop"))
            .put("uv_index",num(raw,"uv")).put("visibility_km",num(raw,"visibility")).put("days",days).put("hourly",hours).put("hours24",future(hours,loc,now));
        JSONObject result=envelope(weather,loc,now,"UAPI","https://uapis.cn/docs/api-reference/get-misc-weather",raw.optString("report_time"));
        result.put("aqi",aqi(raw,"aqi"));return result;
    }
    static JSONObject vsaa(JSONObject raw,JSONObject loc,long now)throws Exception{
        if(!raw.optBoolean("success")||raw.optInt("code")!=200)throw new IOException("Backup weather unavailable");
        JSONObject location=raw.getJSONObject("location"),current=raw.getJSONObject("current");
        verify(loc,location.optString("province"),location.optString("name",raw.optString("city")),"");requireTemperature(current,"temperature");
        JSONArray days=new JSONArray(),rows=raw.optJSONArray("forecast");
        if(rows!=null)for(int i=0;i<Math.min(10,rows.length());i++){
            JSONObject d=rows.optJSONObject(i);if(d==null||!date(d.optString("date")))continue;
            String date=d.getString("date");String[] computed=computedSun(loc,date);
            days.put(new JSONObject().put("date",date).put("code",condition(d.optString("day_weather")) instanceof Number?condition(d.optString("day_weather")):condition(d.optString("night_weather"))).put("hi_f",num(d,"max_temp")).put("lo_f",num(d,"min_temp"))
                .put("precip_pct",JSONObject.NULL).put("wind_mph",JSONObject.NULL)
                .put("sunrise",computed==null?JSONObject.NULL:date+"T"+computed[0]).put("sunset",computed==null?JSONObject.NULL:date+"T"+computed[1]));
        }
        JSONObject today=today(days,loc,now);Object speed=num(current,"wind_speed");
        Object rise=today.opt("sunrise"),set=today.opt("sunset");
        if(!(rise instanceof String)||!(set instanceof String)){String date=local(loc,now,"yyyy-MM-dd");String[] computed=computedSun(loc,date);if(computed!=null){if(!(rise instanceof String))rise=date+"T"+computed[0];if(!(set instanceof String))set=date+"T"+computed[1];}}
        JSONObject w=new JSONObject().put("temp_f",num(current,"temperature")).put("feels_f",num(current,"feels_like")).put("humidity",bounded(current,"humidity",0,100))
            .put("code",condition(current.optString("weather")) instanceof Number?condition(current.optString("weather")):today.opt("code")).put("wind_mph",speed instanceof Number?((Number)speed).doubleValue()*3.6:JSONObject.NULL).put("wind_level",current.optString("wind_level"))
            .put("hi_f",today.opt("hi_f")).put("lo_f",today.opt("lo_f")).put("sunrise",rise==null?JSONObject.NULL:rise).put("sunset",set==null?JSONObject.NULL:set)
            .put("days",days).put("hourly",new JSONArray()).put("hours24",new JSONArray());
        return envelope(w,loc,now,"万象数据","https://api.vsaa.cn/detail/16",current.optString("updated_at")).put("fallback",true);
    }
    /** Open-Meteo (free, no key) only fills fields the backup source lacks; it never overwrites
        live backup values and never touches primary data. Field-name convention of this file:
        temp_f/hi_f/lo_f/feels_f actually hold degrees Celsius, wind_mph actually holds km/h,
        which is exactly Open-Meteo's default units, so values copy across unchanged.
        Any Open-Meteo failure returns the backup result untouched. */
    static JSONObject fillFromOpenMeteo(JSONObject result,JSONObject loc,long now,Fetch fetch){
        try{
            if(result==null||!result.optBoolean("fallback")||!hasCoordinates(loc))return result;
            JSONObject weather=result.optJSONObject("weather");if(weather==null)return result;
            try{
                JSONObject om=parseOpenMeteo(fetch.get(openMeteoUrl(loc),6000),loc,now);
                if(om!=null){
                    for(String key:new String[]{"hi_f","lo_f","sunrise","sunset","precip_pct","uv_index","visibility_km","is_day"})
                        if(!(weather.opt(key)instanceof Number)&&!(weather.opt(key)instanceof String)&&om.opt(key)!=null&&om.opt(key)!=JSONObject.NULL)weather.put(key,om.get(key));
                    if(weather.optJSONArray("hourly")==null||weather.optJSONArray("hourly").length()==0)weather.put("hourly",om.getJSONArray("hourly"));
                    if(weather.optJSONArray("hours24")==null||weather.optJSONArray("hours24").length()==0)weather.put("hours24",om.getJSONArray("hours24"));
                    JSONArray days=weather.optJSONArray("days");
                    if(days==null||days.length()==0)weather.put("days",om.getJSONArray("days"));
                    else{
                        JSONArray omDays=om.getJSONArray("days");
                        for(int i=0;i<days.length();i++){
                            JSONObject day=days.optJSONObject(i);if(day==null)continue;
                            for(int j=0;j<omDays.length();j++){
                                JSONObject candidate=omDays.optJSONObject(j);
                                if(candidate==null||!day.optString("date").equals(candidate.optString("date")))continue;
                                for(String key:new String[]{"code","hi_f","lo_f","precip_pct","wind_mph","sunrise","sunset"})
                                    if(!(day.opt(key)instanceof Number)&&!(day.opt(key)instanceof String)&&candidate.opt(key)!=null&&candidate.opt(key)!=JSONObject.NULL)day.put(key,candidate.get(key));
                                break;
                            }
                        }
                    }
                }
            }catch(Exception ignored){}
            try{
                if(result.isNull("aqi")){
                    Object aqi=chinaAqi(fetch.get(openMeteoAirUrl(loc),6000).optJSONObject("current"));
                    if(aqi!=JSONObject.NULL)result.put("aqi",aqi);
                }
            }catch(Exception ignored){}
        }catch(Exception ignored){}
        return result;
    }
    /** Third source when both UAPI and the backup fail: a complete Open-Meteo result, still
        marked fallback so the primary is retried after the short fallback cache window. */
    static JSONObject openMeteo(JSONObject loc,long now,Fetch fetch)throws Exception{
        if(!hasCoordinates(loc))throw new IOException("Open-Meteo needs saved coordinates");
        JSONObject raw=fetch.get(openMeteoUrl(loc),8000),current=raw.optJSONObject("current"),om=parseOpenMeteo(raw,loc,now);
        if(current==null||om==null||!(bounded(current,"temperature_2m",-100,70)instanceof Number))throw new IOException("Open-Meteo weather unavailable");
        JSONObject weather=new JSONObject().put("temp_f",num(current,"temperature_2m")).put("feels_f",num(current,"apparent_temperature"))
            .put("humidity",bounded(current,"relative_humidity_2m",0,100)).put("code",om.opt("code")).put("wind_mph",num(current,"wind_speed_10m")).put("wind_level","")
            .put("hi_f",om.opt("hi_f")).put("lo_f",om.opt("lo_f")).put("sunrise",om.opt("sunrise")).put("sunset",om.opt("sunset"))
            .put("precip_pct",om.opt("precip_pct")).put("uv_index",om.opt("uv_index")).put("visibility_km",om.opt("visibility_km"))
            .put("days",om.getJSONArray("days")).put("hourly",om.getJSONArray("hourly")).put("hours24",om.getJSONArray("hours24"));
        JSONObject result=envelope(weather,loc,now,"Open-Meteo","https://open-meteo.com/",current.optString("time")).put("fallback",true);
        weather.put("is_day",om.opt("is_day"));
        try{result.put("aqi",chinaAqi(fetch.get(openMeteoAirUrl(loc),6000).optJSONObject("current")));}catch(Exception ignored){}
        return result;
    }
    private static boolean hasCoordinates(JSONObject loc){
        Object a=loc.opt("latitude"),b=loc.opt("longitude");
        return a instanceof Number&&b instanceof Number&&Double.isFinite(((Number)a).doubleValue())&&Double.isFinite(((Number)b).doubleValue())
            &&((Number)a).doubleValue()>=-90&&((Number)a).doubleValue()<=90&&((Number)b).doubleValue()>=-180&&((Number)b).doubleValue()<=180;
    }
    static String openMeteoUrl(JSONObject loc)throws Exception{
        return "https://api.open-meteo.com/v1/forecast?latitude="+loc.optDouble("latitude")+"&longitude="+loc.optDouble("longitude")
            +"&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day"
            +"&hourly=temperature_2m,weather_code,precipitation_probability,wind_speed_10m,visibility,is_day,uv_index"
            +"&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset"
            +"&timezone="+encode(loc.optString("timezone"))+"&forecast_days=7";
    }
    static String openMeteoAirUrl(JSONObject loc)throws Exception{
        return "https://air-quality-api.open-meteo.com/v1/air-quality?latitude="+loc.optDouble("latitude")+"&longitude="+loc.optDouble("longitude")
            +"&current=pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,us_aqi&timezone="+encode(loc.optString("timezone"));
    }
    /** Normalises an Open-Meteo forecast response into this file's field names, or null when the
        payload has no usable daily/hourly arrays. WMO weather_code values already match the
        condition codes condition() produces, so they copy across directly. */
    static JSONObject parseOpenMeteo(JSONObject raw,JSONObject loc,long now)throws Exception{
        if(raw==null)return null;
        JSONObject daily=raw.optJSONObject("daily"),hourly=raw.optJSONObject("hourly"),current=raw.optJSONObject("current");
        JSONArray dailyTime=daily==null?null:daily.optJSONArray("time"),hourlyTime=hourly==null?null:hourly.optJSONArray("time");
        if(dailyTime==null&&hourlyTime==null)return null;
        JSONArray days=new JSONArray(),hours=new JSONArray();
        if(dailyTime!=null)for(int i=0;i<Math.min(10,dailyTime.length());i++){
            String date=dailyTime.optString(i);if(!date(date))continue;
            Object rise=solarTime(date,arrayString(daily,"sunrise",i)),set=solarTime(date,arrayString(daily,"sunset",i));
            if(rise==JSONObject.NULL||set==JSONObject.NULL){String[] computed=computedSun(loc,date);if(computed!=null){if(rise==JSONObject.NULL)rise=date+"T"+computed[0];if(set==JSONObject.NULL)set=date+"T"+computed[1];}}
            days.put(new JSONObject().put("date",date).put("code",arrayCode(daily,"weather_code",i)).put("hi_f",arrayNum(daily,"temperature_2m_max",i)).put("lo_f",arrayNum(daily,"temperature_2m_min",i))
                .put("precip_pct",arrayBounded(daily,"precipitation_probability_max",i,0,100)).put("wind_mph",arrayNum(daily,"wind_speed_10m_max",i))
                .put("sunrise",rise).put("sunset",set));
        }
        if(hourlyTime!=null)for(int i=0;i<Math.min(240,hourlyTime.length());i++){
            String t=hourlyTime.optString(i);if(!t.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?"))continue;
            Object isDay=arrayNum(hourly,"is_day",i);
            hours.put(new JSONObject().put("t",t).put("temp_f",arrayNum(hourly,"temperature_2m",i)).put("code",arrayCode(hourly,"weather_code",i))
                .put("precip_pct",arrayBounded(hourly,"precipitation_probability",i,0,100)).put("wind_mph",arrayNum(hourly,"wind_speed_10m",i))
                .put("is_day",isDay instanceof Number?((Number)isDay).intValue():daylight(days,t)));
        }
        JSONObject today=today(days,loc,now);
        int todayIndex=-1,currentHour=-1;
        if(dailyTime!=null)for(int i=0;i<dailyTime.length();i++)if(local(loc,now,"yyyy-MM-dd").equals(dailyTime.optString(i))){todayIndex=i;break;}
        if(hourlyTime!=null)for(int i=0;i<hourlyTime.length();i++)if(hourlyTime.optString(i).startsWith(local(loc,now,"yyyy-MM-dd'T'HH"))){currentHour=i;break;}
        Object uv=todayIndex>=0?arrayBounded(daily,"uv_index_max",todayIndex,0,30):JSONObject.NULL;
        if(!(uv instanceof Number)&&currentHour>=0)uv=arrayBounded(hourly,"uv_index",currentHour,0,30);
        Object precip=todayIndex>=0?arrayBounded(daily,"precipitation_probability_max",todayIndex,0,100):JSONObject.NULL;
        if(!(precip instanceof Number)&&currentHour>=0)precip=arrayBounded(hourly,"precipitation_probability",currentHour,0,100);
        Object visibility=currentHour>=0?arrayNum(hourly,"visibility",currentHour):JSONObject.NULL;
        Object isDay=current==null?JSONObject.NULL:num(current,"is_day");
        return new JSONObject().put("code",current==null?today.opt("code"):codeValue(current.opt("weather_code")))
            .put("hi_f",today.opt("hi_f")).put("lo_f",today.opt("lo_f")).put("sunrise",today.opt("sunrise")).put("sunset",today.opt("sunset"))
            .put("precip_pct",precip).put("uv_index",uv)
            .put("visibility_km",visibility instanceof Number&&((Number)visibility).doubleValue()>=0?Math.round(((Number)visibility).doubleValue()/100.0)/10.0:JSONObject.NULL)
            .put("is_day",isDay instanceof Number?((Number)isDay).intValue():JSONObject.NULL)
            .put("days",days).put("hourly",hours).put("hours24",future(hours,loc,now));
    }
    private static Object solarTime(String date,String s){return s!=null&&s.startsWith(date+"T")&&s.length()>=16?s.substring(0,16):JSONObject.NULL;}
    private static String arrayString(JSONObject section,String key,int i){JSONArray a=section==null?null:section.optJSONArray(key);Object v=a==null||i>=a.length()?null:a.opt(i);return v instanceof String?(String)v:null;}
    private static Object arrayNum(JSONObject section,String key,int i){
        JSONArray a=section==null?null:section.optJSONArray(key);Object v=a==null||i>=a.length()?null:a.opt(i);
        if(!(v instanceof Number))return JSONObject.NULL;double d=((Number)v).doubleValue();return Double.isFinite(d)?d:JSONObject.NULL;
    }
    private static Object arrayBounded(JSONObject section,String key,int i,double min,double max){Object n=arrayNum(section,key,i);return n instanceof Number&&((Number)n).doubleValue()>=min&&((Number)n).doubleValue()<=max?n:JSONObject.NULL;}
    private static Object arrayCode(JSONObject section,String key,int i){JSONArray a=section==null?null:section.optJSONArray(key);return codeValue(a==null||i>=a.length()?null:a.opt(i));}
    private static Object codeValue(Object v){return v instanceof Number&&Double.isFinite(((Number)v).doubleValue())?((Number)v).intValue():JSONObject.NULL;}
    /** Chinese-standard AQI (HJ 633) estimated from Open-Meteo CAMS pollutant concentrations:
        PM2.5/PM10 use the 24-hour IAQI breakpoints, gases the 1-hour ones (CO converted from
        ug/m3 to mg/m3). Same scale and category wording as the primary source; the value is a
        model estimate, not a station reading, hence estimated=true. Requires a particulate
        reading so a lone low gas value cannot report clean air. */
    static Object chinaAqi(JSONObject current)throws Exception{
        if(current==null)return JSONObject.NULL;
        String[] names={"PM2.5","PM10","O3","NO2","SO2","CO"};
        String[] keys={"pm2_5","pm10","ozone","nitrogen_dioxide","sulphur_dioxide","carbon_monoxide"};
        double[][] points={{0,35,75,115,150,250,350,500},{0,50,150,250,350,420,500,600},{0,160,200,300,400,800,1000,1200},
            {0,100,200,700,1200,2340,3090,3840},{0,150,500,650,800,1600,2100,2620},{0,5,10,35,60,90,120,150}};
        double best=-1;String primary=null;boolean particulate=false;
        for(int i=0;i<keys.length;i++){
            Object n=num(current,keys[i]);if(!(n instanceof Number))continue;
            double concentration=((Number)n).doubleValue()/(i==5?1000.0:1.0);
            if(!(concentration>=0))continue;
            if(i<2)particulate=true;
            double iaqi=iaqi(concentration,points[i]);
            if(iaqi>best){best=iaqi;primary=names[i];}
        }
        if(!particulate||best<0)return JSONObject.NULL;
        int value=(int)Math.min(500,Math.round(best));
        return new JSONObject().put("value",value).put("standard","CN").put("category",category(value)).put("estimated",true).put("primary",primary);
    }
    private static double iaqi(double concentration,double[] points){
        double[] levels={0,50,100,150,200,300,400,500};
        if(concentration>=points[points.length-1])return 500;
        for(int i=1;i<points.length;i++)if(concentration<=points[i])
            return levels[i-1]+(concentration-points[i-1])/(points[i]-points[i-1])*(levels[i]-levels[i-1]);
        return 500;
    }
    private static String category(int v){return v<=50?"优":v<=100?"良":v<=150?"轻度污染":v<=200?"中度污染":v<=300?"重度污染":"严重污染";}
    private static JSONObject envelope(JSONObject weather,JSONObject loc,long now,String source,String url,String report)throws Exception{
        weather.put("is_day",JSONObject.NULL);
        Object time=observationTime(report,loc);
        if(time instanceof Number&&(now-((Number)time).longValue()*1000>6*3600000L||((Number)time).longValue()*1000-now>600000))throw new IOException("Weather observation is out of date");
        return new JSONObject().put("ok",true).put("cache_version",3).put("location_key",LocalWeather.key(loc)).put("weather",weather).put("weather_at",time).put("fetched_at",now)
            .put("source",source).put("source_url",url).put("city",loc.getString("name")).put("aqi",JSONObject.NULL).put("fallback",false);
    }
    private static Object observationTime(String s,JSONObject loc){
        if(s==null||!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}(:[0-9]{2})?"))return JSONObject.NULL;
        try{SimpleDateFormat f=new SimpleDateFormat(s.length()==19?"yyyy-MM-dd'T'HH:mm:ss":"yyyy-MM-dd'T'HH:mm",Locale.US);f.setLenient(false);f.setTimeZone(TimeZone.getTimeZone(loc.optString("timezone")));return f.parse(s.replace(' ','T')).getTime()/1000;}catch(Exception e){return JSONObject.NULL;}
    }
    private static String local(JSONObject loc,long now,String pattern){SimpleDateFormat f=new SimpleDateFormat(pattern,Locale.US);f.setTimeZone(TimeZone.getTimeZone(loc.optString("timezone")));return f.format(new Date(now));}
    private static JSONObject today(JSONArray days,JSONObject loc,long now){String date=local(loc,now,"yyyy-MM-dd");for(int i=0;i<days.length();i++)if(date.equals(days.optJSONObject(i).optString("date")))return days.optJSONObject(i);return new JSONObject();}
    private static JSONArray future(JSONArray hours,JSONObject loc,long now){JSONArray out=new JSONArray();String current=local(loc,now,"yyyy-MM-dd'T'HH");for(int i=0;i<hours.length()&&out.length()<24;i++)if(hours.optJSONObject(i).optString("t").substring(0,13).compareTo(current)>=0)out.put(hours.optJSONObject(i));return out;}
    private static boolean date(String s){return s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}");}
    private static Object daylight(JSONArray days,String time){
        for(int i=0;i<days.length();i++){JSONObject day=days.optJSONObject(i);if(!time.startsWith(day.optString("date")))continue;String rise=day.optString("sunrise"),set=day.optString("sunset");
            if(rise.length()>=16&&set.length()>=16){String clock=time.substring(11,16);return clock.compareTo(rise.substring(11,16))>=0&&clock.compareTo(set.substring(11,16))<0?1:0;}}
        return JSONObject.NULL;
    }
    private static Object solar(String date,String s){return s.matches("[0-9]{2}:[0-9]{2}")?date+"T"+s:JSONObject.NULL;}
    /** Local sunrise/sunset ("HH:mm" in the location timezone) from the saved coordinates, NOAA solar
        position algorithm; null when coordinates/timezone are missing or invalid, or on polar day/night. */
    static String[] computedSun(JSONObject loc,String date){
        try{
            Object a=loc.opt("latitude"),b=loc.opt("longitude");
            if(!(a instanceof Number)||!(b instanceof Number)||!date(date))return null;
            double lat=((Number)a).doubleValue(),lon=((Number)b).doubleValue();
            if(!Double.isFinite(lat)||!Double.isFinite(lon)||lat<-90||lat>90||lon<-180||lon>180)return null;
            String zone=loc.optString("timezone");boolean known=false;
            for(String id:TimeZone.getAvailableIDs())if(id.equals(zone)){known=true;break;}
            if(!known)return null;
            Calendar cal=Calendar.getInstance(TimeZone.getTimeZone(zone));cal.setLenient(false);cal.clear();
            cal.set(Integer.parseInt(date.substring(0,4)),Integer.parseInt(date.substring(5,7))-1,Integer.parseInt(date.substring(8,10)),12,0,0);
            long noon=cal.getTimeInMillis();double offset=(cal.get(Calendar.ZONE_OFFSET)+cal.get(Calendar.DST_OFFSET))/60000.0;
            double midnight=(noon-43200000L)/86400000.0+2440587.5;
            double[] first=sunMinutes(lat,lon,midnight+0.5,offset);if(first==null)return null;
            double[] rise=sunMinutes(lat,lon,midnight+first[0]/1440,offset),set=sunMinutes(lat,lon,midnight+first[1]/1440,offset);
            if(rise==null||set==null)return null;
            return new String[]{clock(rise[0]),clock(set[1])};
        }catch(Exception e){return null;}
    }
    private static String clock(double minutes){long total=((Math.round(minutes)%1440)+1440)%1440;return String.format(Locale.US,"%02d:%02d",total/60,total%60);}
    private static double[] sunMinutes(double lat,double lon,double julianDay,double offsetMinutes){
        double century=(julianDay-2451545)/36525;
        double meanLong=(280.46646+century*(36000.76983+0.0003032*century))%360;
        double anomaly=357.52911+century*(35999.05029-0.0001537*century);
        double eccentricity=0.016708634-century*(0.000042037+0.0000001267*century);
        double anomalyRad=Math.toRadians(anomaly);
        double equationOfCenter=Math.sin(anomalyRad)*(1.914602-century*(0.004817+0.000014*century))
            +Math.sin(2*anomalyRad)*(0.019993-0.000101*century)+Math.sin(3*anomalyRad)*0.000289;
        double omega=125.04-1934.136*century;
        double apparentLong=meanLong+equationOfCenter-0.00569-0.00478*Math.sin(Math.toRadians(omega));
        double meanObliquity=23+(26+((21.448-century*(46.815+century*(0.00059-century*0.001813))))/60)/60;
        double obliquity=meanObliquity+0.00256*Math.cos(Math.toRadians(omega));
        double declination=Math.toDegrees(Math.asin(Math.sin(Math.toRadians(obliquity))*Math.sin(Math.toRadians(apparentLong))));
        double y=Math.pow(Math.tan(Math.toRadians(obliquity/2)),2);
        double equationOfTime=4*Math.toDegrees(y*Math.sin(2*Math.toRadians(meanLong))-2*eccentricity*Math.sin(anomalyRad)
            +4*eccentricity*y*Math.sin(anomalyRad)*Math.cos(2*Math.toRadians(meanLong))
            -0.5*y*y*Math.sin(4*Math.toRadians(meanLong))-1.25*eccentricity*eccentricity*Math.sin(2*anomalyRad));
        double cosHourAngle=Math.cos(Math.toRadians(90.833))/(Math.cos(Math.toRadians(lat))*Math.cos(Math.toRadians(declination)))
            -Math.tan(Math.toRadians(lat))*Math.tan(Math.toRadians(declination));
        if(!(cosHourAngle>=-1&&cosHourAngle<=1))return null;
        double hourAngle=Math.toDegrees(Math.acos(cosHourAngle)),noon=720-4*lon-equationOfTime+offsetMinutes;
        return new double[]{noon-hourAngle*4,noon+hourAngle*4};
    }
    static Object num(JSONObject o,String key){Object n=o.opt(key);if(n==null||n==JSONObject.NULL||n instanceof Boolean)return JSONObject.NULL;try{double d=n instanceof Number?((Number)n).doubleValue():Double.parseDouble(n.toString());return Double.isFinite(d)?d:JSONObject.NULL;}catch(Exception e){return JSONObject.NULL;}}
    private static Object bounded(JSONObject o,String key,double min,double max){Object n=num(o,key);return n instanceof Number&&((Number)n).doubleValue()>=min&&((Number)n).doubleValue()<=max?n:JSONObject.NULL;}
    private static Object percentage(JSONObject o,String a,String b){return o.has(a)?bounded(o,a,0,100):bounded(o,b,0,100);}
    private static void requireTemperature(JSONObject o,String key)throws Exception{if(!(bounded(o,key,-100,70) instanceof Number))throw new IOException("Missing weather temperature");}
    private static Object aqi(JSONObject o,String key)throws Exception{Object n=bounded(o,key,0,500);if(!(n instanceof Number))return JSONObject.NULL;int v=((Number)n).intValue();return new JSONObject().put("value",v).put("standard","CN").put("category",category(v));}
    static Object condition(String s){
        if(s==null||s.equals("null"))return JSONObject.NULL;
        if(s.contains("雷"))return 95;if(s.contains("冻雨"))return 66;if(s.contains("雨夹雪"))return 68;
        if(s.contains("雪"))return s.contains("大")||s.contains("暴")?75:s.contains("中")?73:71;
        if(s.contains("雨"))return s.contains("暴")?82:s.contains("大")?65:s.contains("中")?63:61;
        if(s.contains("雾"))return 45;if(s.contains("霾"))return 48;if(s.contains("阴"))return 3;if(s.contains("多云"))return 2;if(s.contains("少云"))return 1;if(s.contains("晴"))return 0;return JSONObject.NULL;
    }
}
