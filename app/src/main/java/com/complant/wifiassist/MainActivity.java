package com.complant.wifiassist;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

public class MainActivity extends Activity {
    private WifiManager wifi;
    private LinearLayout results;
    private TextView status;
    private BroadcastReceiver receiver;
    private static final int LOCATION_PERMISSION = 42;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        buildScreen();
        receiver = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) { showNetworks(); }
        };
        IntentFilter filter = new IntentFilter(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(receiver, filter);
        showNetworks();
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(28, 36, 28, 24);
        root.setBackgroundColor(0xFF07101F);
        TextView title = new TextView(this);
        title.setText("⌁  WiFi Assist AI"); title.setTextColor(0xFFFFD36A); title.setTextSize(27); title.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(title);
        TextView subtitle = new TextView(this);
        subtitle.setText("NEARBY NETWORK SCANNER"); subtitle.setTextColor(0xFFB8C3D4); subtitle.setTextSize(12); subtitle.setPadding(0, 8, 0, 18);
        root.addView(subtitle);
        status = new TextView(this); status.setTextColor(0xFFEAF0F8); status.setTextSize(14); status.setPadding(0, 4, 0, 14); root.addView(status);
        Button scan = new Button(this); scan.setText("SCAN NEARBY WI-FI"); scan.setOnClickListener(v -> scanNetworks()); root.addView(scan);
        Button settings = new Button(this); settings.setText("OPEN WI-FI SETTINGS"); settings.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS))); root.addView(settings);
        ScrollView scroll = new ScrollView(this); results = new LinearLayout(this); results.setOrientation(LinearLayout.VERTICAL); results.setPadding(0, 14, 0, 0); scroll.addView(results);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        TextView note = new TextView(this);
        note.setText("Security note: Android does not reveal passwords for nearby networks. This app shows network names, signal and advertised security only. Connect only to networks you own or have permission to use. For secured networks, ask the owner for the password.");
        note.setTextColor(0xFFB8C3D4); note.setTextSize(12); note.setPadding(0, 16, 0, 0); root.addView(note);
        setContentView(root);
    }

    private boolean hasLocationPermission() {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void scanNetworks() {
        if (!hasLocationPermission()) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION}, LOCATION_PERMISSION);
            return;
        }
        if (wifi == null || !wifi.isWifiEnabled()) {
            status.setText("Turn on Wi-Fi, then scan again.");
            startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
            return;
        }
        status.setText("Scanning… Android may limit how often apps can scan.");
        boolean started = wifi.startScan();
        showNetworks();
        if (!started) status.setText("Showing the latest scan results. Android may be limiting new scans; try again shortly.");
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request == LOCATION_PERMISSION && grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) scanNetworks();
        else status.setText("Location permission is needed by Android to scan nearby Wi-Fi names. You can still open Wi-Fi settings.");
    }

    private void showNetworks() {
        if (results == null || wifi == null) return;
        results.removeAllViews();
        if (!hasLocationPermission()) { status.setText("Tap SCAN and allow the location permission to view nearby Wi-Fi networks."); return; }
        List<ScanResult> list;
        try { list = new ArrayList<>(wifi.getScanResults()); }
        catch (SecurityException e) { status.setText("Android did not grant permission to read scan results."); return; }
        Collections.sort(list, (a,b) -> Integer.compare(b.level, a.level));
        status.setText(list.size() + " network(s) found · strongest signal first");
        if (list.isEmpty()) { addRow("No scan results yet", "Turn on Wi-Fi and location, then tap Scan."); return; }
        for (ScanResult item : list) {
            String ssid = item.SSID == null || item.SSID.isEmpty() ? "Hidden network" : item.SSID;
            String caps = item.capabilities == null ? "" : item.capabilities.toUpperCase();
            String security = caps.contains("WPA3") ? "WPA3 secured" : caps.contains("WPA2") ? "WPA2 secured" : caps.contains("WEP") ? "WEP (outdated security)" : (caps.contains("WPA") ? "WPA secured" : "Open network");
            String signal = item.level >= -55 ? "Strong" : item.level >= -70 ? "Good" : "Weak";
            addRow(ssid, security + "  ·  " + signal + " (" + item.level + " dBm)  ·  " + item.frequency + " MHz");
        }
    }

    private void addRow(String name, String detail) {
        TextView row = new TextView(this);
        row.setText(name + "\n" + detail);
        row.setTextColor(0xFFF4F6FA); row.setTextSize(15); row.setPadding(18, 18, 18, 18);
        row.setBackgroundColor(0xFF17243A);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2); lp.setMargins(0, 0, 0, 10); results.addView(row, lp);
    }

    @Override protected void onDestroy() {
        if (receiver != null) { try { unregisterReceiver(receiver); } catch (IllegalArgumentException ignored) {} }
        super.onDestroy();
    }
}
