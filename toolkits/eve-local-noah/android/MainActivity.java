package si.avoado.eve.noah.local;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.*;

// All document access is initiated by a visible user selection. The APK has no
// Internet permission and the embedded site has no generic file/URL bridge.
public final class MainActivity extends Activity {
    private static final String HOST="eve-noah.invalid";
    private static final String ROOT="https://"+HOST+"/";
    private static final int OPEN=41, SAVE=42;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private final Export export = new Export();

    private WebResourceResponse reply(String type,InputStream stream) {
        WebResourceResponse r=new WebResourceResponse(type,
                type.startsWith("text/") ? "utf-8" : null,stream);
        Map<String,String> headers=new HashMap<>();
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Cache-Control","no-store");
        r.setResponseHeaders(headers);
        return r;
    }
    private WebResourceResponse local(WebResourceRequest request) {
        Uri uri=request.getUrl();
        if (request.getMethod().equals("GET") && uri.toString().startsWith(ROOT)) {
            String path=uri.toString().substring(ROOT.length());
            String mime=null;
            switch(path) {
                case "index.html": case "check.html": mime="text/html";break;
                case "app.js": case "engine.js": case "verify.js": mime="text/javascript";break;
                case "ui.css":mime="text/css";break;
                case "wllama.wasm": case "wllama-compat.wasm": mime="application/wasm";break;
                case "manifest.webmanifest":mime="application/manifest+json";break;
                case "icon.svg":mime="image/svg+xml";break;
                case "models/main-base.gguf": case "models/eve-design-lora-v2.gguf":
                case "models/eve-extract-lora.gguf": case "models/B-D.gguf":
                    mime="application/octet-stream";break;
                case "models/bundled.json":mime="application/json";break;
            }
            if(mime!=null){
                try{return reply(mime,getAssets().open(path));}catch(IOException ignored){}
            }
        }
        return new WebResourceResponse("text/plain","utf-8",404,"Not Found",
                Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web=new WebView(this);
        web.setBackgroundColor(0xfffaf8f2);
        web.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(web);
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        web.addJavascriptInterface(export,"EveExport");
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                return local(r);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                String url=r.getUrl().toString();
                return !(url.equals(ROOT+"index.html") || url.equals(ROOT+"check.html"));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p) {
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{startActivityForResult(i,OPEN);}catch(Exception e){picker=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        web.loadUrl(ROOT+"index.html");
    }

    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if(code==OPEN&&picker!=null) {
            ArrayList<Uri> selected=new ArrayList<>();
            if(result==RESULT_OK&&data!=null){
                if(data.getClipData()!=null){
                    for(int i=0;i<data.getClipData().getItemCount();i++)
                        selected.add(data.getClipData().getItemAt(i).getUri());
                } else if(data.getData()!=null)selected.add(data.getData());
            }
            selected.removeIf(u->u==null||!"content".equals(u.getScheme()));
            picker.onReceiveValue(selected.isEmpty()?null:selected.toArray(new Uri[0]));
            picker=null;
        }else if(code==SAVE) {
            final Uri dest=result==RESULT_OK&&data!=null ? data.getData():null;
            new Thread(()->export.finish(dest)).start();
        }
    }
    @Override protected void onDestroy(){
        if(picker!=null)picker.onReceiveValue(null);
        picker=null; web.removeJavascriptInterface("EveExport");web.destroy();export.discard();
        super.onDestroy();
    }
    private void feedback(String text){
        runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_LONG).show());
    }
    public final class Export {
        private File file;
        private FileOutputStream out;
        private int expected,received;
        private String title;
        synchronized void discard(){
            try{if(out!=null)out.close();}catch(IOException ignored){}
            if(file!=null)file.delete();
            file=null;out=null;title=null;
        }
        @JavascriptInterface public synchronized boolean begin(String name,int size){
            if(name==null||name.length()>240||name.contains("/")||name.contains("\\")||name.equals(".")||name.equals("..")
                ||name.isEmpty()||name.matches(".*[\\p{Cntrl}].*")||size<0||size>100*1024*1024||file!=null)return false;
            try{
                title=name;file=File.createTempFile("eve-", ".part",getCacheDir());
                out=new FileOutputStream(file);expected=size;received=0;
                return true;
            }catch(IOException e){discard();return false;}
        }
        @JavascriptInterface public synchronized boolean append(String chunk){
            if(out==null||chunk==null||chunk.length()>400000)return false;
            try{
                byte[] b=Base64.decode(chunk,Base64.NO_WRAP);
                if(b.length>expected-received){discard();return false;}
                out.write(b);received+=b.length;return true;
            }catch(Exception e){discard();return false;}
        }
        @JavascriptInterface public synchronized void abort(){if(out!=null)discard();}
        @JavascriptInterface public synchronized boolean choose(){
            if(out==null||received!=expected)return false;
            try{out.close();out=null;}catch(IOException e){discard();return false;}
            final String n=title;
            runOnUiThread(()->{
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,n);
                try{startActivityForResult(i,SAVE);}catch(Exception e){discard();feedback("保存先を開けませんでした。");}
            });return true;
        }
        synchronized void finish(Uri dest){
            if(dest==null||!"content".equals(dest.getScheme())||file==null||out!=null){discard();return;}
            try(InputStream in=new FileInputStream(file);
                OutputStream dst=getContentResolver().openOutputStream(dest,"wt")){
                if(dst==null)throw new IOException();
                byte[] buf=new byte[65536];int n,total=0;
                while((n=in.read(buf))!=-1){dst.write(buf,0,n);total+=n;}
                dst.flush();if(total!=expected)throw new IOException();
            }catch(Exception e){feedback("書き出しに失敗しました。保存履歴からやり直せます。");return;}
            finally{discard();}
            feedback("ファイルを保存しました。");
        }
    }
}
