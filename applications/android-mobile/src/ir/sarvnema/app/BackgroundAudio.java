package ir.sarvnema.app;

import android.app.Activity;
import android.content.Intent;
import android.os.*;
import android.webkit.*;
import ir.sarvnema.shell.UrlPolicy;
import org.json.*;
import java.io.*;

/** Read-only snapshots from the trusted top-level page; no privileged JS interface. */
final class BackgroundAudio {
    private final String bridge;
    private final Activity activity;
    private final WebView web;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private JSONObject snapshot;
    private String capturedPage;
    private long captured;
    private int epoch;
    private boolean foreground;
    private final Runnable poll=new Runnable(){@Override public void run(){
        if(!foreground)return;
        int generation=epoch;
        String originPage=web.getUrl();
        if(UrlPolicy.trusted(originPage)){
            restoreNativeAudio(originPage,generation);
            web.evaluateJavascript(bridge+".capture()",value->{
                if(epoch!=generation||!originPage.equals(web.getUrl()))return;
                snapshot=decode(value);capturedPage=originPage;captured=SystemClock.elapsedRealtime();
            });
        }
        handler.postDelayed(this,750);
    }};
    BackgroundAudio(Activity activity,WebView web){
        this.activity=activity;this.web=web;
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(activity.getResources().openRawResource(R.raw.audio_handoff),"UTF-8"))){
            StringBuilder js=new StringBuilder();String line;
            while((line=reader.readLine())!=null)js.append(line).append('\n');
            bridge=js.toString().trim();
        }catch(IOException unavailable){throw new IllegalStateException("Missing packaged audio handoff",unavailable);}
    }
    private static JSONObject decode(String value){
        try{Object raw=new JSONTokener(value==null?"null":value).nextValue();return raw instanceof String?new JSONObject((String)raw):null;}
        catch(JSONException bad){return null;}
    }
    void resume(){
        ++epoch;foreground=true;snapshot=null;web.onResume();
        handler.removeCallbacksAndMessages(null);handler.post(poll);
    }
    private void restoreNativeAudio(String originPage,int generation){
        Bundle state=AudioPlaybackService.snapshot();
        if(state==null)return;
        long session=state.getLong("session");
        String script=bridge+".restore("+JSONObject.quote(state.getString("id",""))+","+JSONObject.quote(generation+":"+session)+","+(state.getLong("position")/1000.0)+","+state.getBoolean("playing")+")";
        web.evaluateJavascript(script,value->{
            if(epoch==generation&&foreground&&originPage.equals(web.getUrl())&&"true".equals(value))AudioPlaybackService.reclaim(session);
        });
    }
    void pause(){
        int generation=++epoch;
        foreground=false;handler.removeCallbacksAndMessages(null);
        String originPage=web.getUrl();
        if(!UrlPolicy.trusted(originPage)){web.onPause();return;}
        // Ask once more BEFORE suspending the renderer (including a first play between polls).
        // If Android has already frozen it, consume only a recent snapshot from this very page.
        Runnable fallback=()->{
            long age=SystemClock.elapsedRealtime()-captured;
            finishPause(generation,originPage,originPage.equals(capturedPage)&&age<2500?snapshot:null,age);
        };
        handler.postDelayed(fallback,220);
        web.evaluateJavascript(bridge+".capture()",value->{
            if(epoch!=generation)return;
            handler.removeCallbacks(fallback);
            finishPause(generation,originPage,decode(value),0);
        });
    }
    private void finishPause(int generation,String originPage,JSONObject track,long age){
        if(epoch!=generation||foreground)return;
        ++epoch; // exactly one owner even if the late callback follows the timeout
        snapshot=null;
        if(!originPage.equals(web.getUrl())){web.onPause();return;}
        // On rapid unlock/relock, native can still own the track. Don't reload or stop it.
        boolean transferred=AudioPlaybackService.snapshot()!=null || (track!=null&&startNative(track,age));
        web.evaluateJavascript("document.querySelectorAll('"+(transferred?"video,audio":"video")+"').forEach(function(m){m.__sarvPlayingSrc='';m.pause();})",null);
        // If the OS rejected the service, leave active web audio available as a fallback.
        if(transferred||track==null)web.onPause();
    }
    private boolean startNative(JSONObject track,long age){
        String url=track.optString("url");
        if(!UrlPolicy.https(url))return false;
        float rate=(float)track.optDouble("rate",1);
        Intent start=new Intent(activity,AudioPlaybackService.class).setAction(AudioPlaybackService.PLAY)
            .putExtra("url",url).putExtra("position",(long)(track.optDouble("position",0)*1000+Math.min(1000,age)*rate))
            .putExtra("title",track.optString("title","سرونما")).putExtra("artist",track.optString("artist",""))
            .putExtra("rate",rate).putExtra("gain",(float)track.optDouble("gain",1));
        if(UrlPolicy.trusted(url)){String cookie=CookieManager.getInstance().getCookie(url);if(cookie!=null)start.putExtra("cookie",cookie);}
        start.putExtra("id",track.optString("id")).putExtra("queue",track.optString("queue","[]"))
            .putExtra("repeat",track.optString("repeat","off")).putExtra("shuffle",track.optBoolean("shuffle",false));
        try{activity.startForegroundService(start);return true;}catch(RuntimeException restricted){return false;}
    }
    void destroy(){++epoch;foreground=false;handler.removeCallbacksAndMessages(null);if(activity.isFinishing())activity.stopService(new Intent(activity,AudioPlaybackService.class));}
}
