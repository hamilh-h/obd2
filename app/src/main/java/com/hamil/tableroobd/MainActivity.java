package com.hamil.tableroobd;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int PERMISO_BT = 7;

    private WebView web;
    private BluetoothSocket socket;
    private InputStream entrada;
    private OutputStream salida;
    private final ExecutorService cola = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0B0D10);
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        web.addJavascriptInterface(new Puente(), "Android");
        web.loadUrl("file:///android_asset/index.html");
        setContentView(web);

        pedirPermiso();
    }

    private void pedirPermiso() {
        if (Build.VERSION.SDK_INT >= 31
                && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, PERMISO_BT);
        }
    }

    private boolean tienePermiso() {
        return Build.VERSION.SDK_INT < 31
                || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private BluetoothAdapter adaptador() {
        BluetoothManager bm = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
        return bm == null ? null : bm.getAdapter();
    }

    private void js(final String codigo) {
        runOnUiThread(() -> web.evaluateJavascript(codigo, null));
    }

    private void cerrar() {
        try { if (socket != null) socket.close(); } catch (Exception ignored) { }
        socket = null;
        entrada = null;
        salida = null;
    }

    private BluetoothSocket abrir(BluetoothDevice d) throws Exception {
        try {
            BluetoothSocket s = d.createRfcommSocketToServiceRecord(SPP);
            s.connect();
            return s;
        } catch (Exception e1) {
            try {
                BluetoothSocket s = d.createInsecureRfcommSocketToServiceRecord(SPP);
                s.connect();
                return s;
            } catch (Exception e2) {
                Method m = d.getClass().getMethod("createRfcommSocket", int.class);
                BluetoothSocket s = (BluetoothSocket) m.invoke(d, 1);
                s.connect();
                return s;
            }
        }
    }

    @Override
    protected void onDestroy() {
        cerrar();
        cola.shutdownNow();
        super.onDestroy();
    }

    private class Puente {

        @JavascriptInterface
        public String dispositivos() {
            JSONArray lista = new JSONArray();
            try {
                if (!tienePermiso()) {
                    runOnUiThread(MainActivity.this::pedirPermiso);
                    return "{\"error\":\"permiso\"}";
                }
                BluetoothAdapter ad = adaptador();
                if (ad == null) return "{\"error\":\"sin_bt\"}";
                if (!ad.isEnabled()) return "{\"error\":\"apagado\"}";
                Set<BluetoothDevice> vinculados = ad.getBondedDevices();
                for (BluetoothDevice d : vinculados) {
                    JSONObject o = new JSONObject();
                    o.put("nombre", d.getName() == null ? "Sin nombre" : d.getName());
                    o.put("mac", d.getAddress());
                    lista.put(o);
                }
                return "{\"lista\":" + lista.toString() + "}";
            } catch (Exception e) {
                return "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
            }
        }

        @JavascriptInterface
        public void conectar(final String mac) {
            cola.execute(() -> {
                cerrar();
                try {
                    BluetoothAdapter ad = adaptador();
                    BluetoothDevice d = ad.getRemoteDevice(mac);
                    socket = abrir(d);
                    entrada = socket.getInputStream();
                    salida = socket.getOutputStream();
                    js("window.alConectar(true, '')");
                } catch (Exception e) {
                    cerrar();
                    js("window.alConectar(false, " + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
                }
            });
        }

        @JavascriptInterface
        public void desconectar() {
            cola.execute(MainActivity.this::cerrar);
        }

        @JavascriptInterface
        public void comando(final int id, final String cmd, final int espera) {
            cola.execute(() -> {
                if (socket == null) {
                    js("window.alResponder(" + id + ", 'DESCONECTADO')");
                    return;
                }
                StringBuilder sb = new StringBuilder();
                try {
                    while (entrada.available() > 0) entrada.read();
                    salida.write((cmd + "\r").getBytes("US-ASCII"));
                    salida.flush();
                    long limite = System.currentTimeMillis() + espera;
                    boolean listo = false;
                    while (System.currentTimeMillis() < limite && !listo) {
                        if (entrada.available() > 0) {
                            int c = entrada.read();
                            if (c == '>') listo = true;
                            else if (c > 0) sb.append((char) c);
                        } else {
                            Thread.sleep(5);
                        }
                    }
                    if (!listo) sb.append("\nTIMEOUT");
                    js("window.alResponder(" + id + ", " + JSONObject.quote(sb.toString()) + ")");
                } catch (Exception e) {
                    cerrar();
                    js("window.alResponder(" + id + ", 'DESCONECTADO')");
                }
            });
        }
    }
}
