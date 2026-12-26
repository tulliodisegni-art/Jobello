package fr.officinadisegni.jobolino;

import android.annotation.SuppressLint;
import android.app.Dialog;
import android.graphics.Color;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

// Candidature faite par le téléphone (telephone.js). @capacitor/inappbrowser ne sait ni injecter un script ni répondre :
// ce module ouvre une page dans une vue web à part, VISIBLE, sans aucun accès à Capacitor, et y place le script fourni
// dans chaque cadre. Ce que la page renvoie n'est jamais cru sur parole : le serveur revérifie tout.
// Tant que l'agent travaille, la page ne se touche pas : « Prendre la main » arrête l'agent et la rend à la personne.
@CapacitorPlugin(name = "AgentPage")
public class AgentPagePlugin extends Plugin {
    private Dialog fenetre;
    private WebView web;
    private boolean charge;
    private boolean prise;
    private String principal = "";
    private final Map<String, JavaScriptReplyProxy> cadres = new LinkedHashMap<>();
    private final Map<Integer, PluginCall> attente = new HashMap<>();
    private int numero;

    private static boolean possibleIci() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
            && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
    }

    @PluginMethod
    public void possible(PluginCall call) {
        call.resolve(new JSObject().put("ok", possibleIci()));
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        String script = call.getString("script", "");
        if (!url.startsWith("https://") || script.isEmpty() || !possibleIci()) {
            call.reject("Page refusée");
            return;
        }
        String titre = call.getString("titre", "Candidature");
        getActivity().runOnUiThread(() -> {
            fermer();
            ouvrir(url, titre, script);
            call.resolve();
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void ouvrir(String url, String titre, String script) {
        WebView page = new WebView(getActivity());
        WebSettings reglages = page.getSettings();
        reglages.setJavaScriptEnabled(true);
        reglages.setDomStorageEnabled(true);
        reglages.setAllowFileAccess(false);
        reglages.setAllowContentAccess(false);
        WebViewCompat.addWebMessageListener(page, "jbNative", Collections.singleton("*"),
            (vue, message, origine, estPrincipal, reponse) -> recevoir(vue, message.getData(), estPrincipal, reponse));
        WebViewCompat.addDocumentStartJavaScript(page, script, Collections.singleton("*"));
        page.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView vue, WebResourceRequest demande) {
                return !"https".equals(demande.getUrl().getScheme()); // ni autre appli, ni page en clair
            }
            @Override
            public void onPageStarted(WebView vue, String adresse, android.graphics.Bitmap icone) {
                charge = false;
            }
            @Override
            public void onPageFinished(WebView vue, String adresse) {
                charge = true;
            }
        });
        web = page;
        charge = false;
        prise = false;

        Dialog d = new Dialog(getActivity(), android.R.style.Theme_Material_Light_NoActionBar);
        LinearLayout racine = new LinearLayout(getActivity());
        racine.setOrientation(LinearLayout.VERTICAL);
        racine.setBackgroundColor(Color.WHITE);

        LinearLayout barre = new LinearLayout(getActivity());
        barre.setGravity(Gravity.CENTER_VERTICAL);
        Button fermer = new Button(getActivity());
        fermer.setText("Fermer");
        TextView texte = new TextView(getActivity());
        texte.setText(titre + " · ton agent postule");
        texte.setGravity(Gravity.CENTER);
        texte.setMaxLines(2);
        Button main = new Button(getActivity());
        main.setText("Prendre la main");
        barre.addView(fermer);
        barre.addView(texte, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        barre.addView(main);

        FrameLayout corps = new FrameLayout(getActivity());
        View bouclier = new View(getActivity());
        bouclier.setClickable(true);
        corps.addView(page, new FrameLayout.LayoutParams(-1, -1));
        corps.addView(bouclier, new FrameLayout.LayoutParams(-1, -1));
        racine.addView(barre, new LinearLayout.LayoutParams(-1, -2));
        racine.addView(corps, new LinearLayout.LayoutParams(-1, 0, 1));

        // Android 15 : la fenêtre passe sous les barres du téléphone et le clavier
        ViewCompat.setOnApplyWindowInsetsListener(racine, (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return insets;
        });
        fermer.setOnClickListener(v -> fermeParLaPersonne());
        main.setOnClickListener(v -> {
            prise = true;
            bouclier.setVisibility(View.GONE);
            main.setVisibility(View.GONE);
            texte.setText("À toi : finis sur le site");
            d.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            notifyListeners("prise", new JSObject());
        });
        d.setOnKeyListener((dialogue, code, evenement) -> {
            if (code != KeyEvent.KEYCODE_BACK) return false;
            if (evenement.getAction() == KeyEvent.ACTION_UP) {
                if (prise && page.canGoBack()) page.goBack();
                else fermeParLaPersonne();
            }
            return true;
        });
        d.setContentView(racine);
        d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        fenetre = d;
        d.show();
        page.loadUrl(url);
    }

    private void recevoir(WebView vue, String donnees, boolean estPrincipal, JavaScriptReplyProxy reponse) {
        if (vue != web || donnees == null) return;
        try {
            JSONObject m = new JSONObject(donnees);
            if (m.has("bonjour")) {
                String id = m.getString("bonjour");
                if (estPrincipal) { // nouvelle page : ses cadres arrivent après elle
                    cadres.clear();
                    principal = id;
                }
                if (cadres.size() < 20) cadres.put(id, reponse);
                return;
            }
            PluginCall call = attente.remove(m.getInt("n"));
            if (call == null) return;
            if (m.has("e")) call.reject(m.getString("e"));
            else call.resolve(new JSObject().put("valeur", m.optString("v", "null")));
        } catch (JSONException e) {
            // message illisible (la page peut écrire n'importe quoi) : ignoré
        }
    }

    @PluginMethod
    public void etat(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (web == null) {
                call.reject("Page fermée");
                return;
            }
            JSArray liste = new JSArray();
            for (String id : cadres.keySet()) liste.put(new JSObject().put("id", id).put("principal", id.equals(principal)));
            JSObject r = new JSObject();
            r.put("url", web.getUrl() == null ? "" : web.getUrl());
            r.put("titre", web.getTitle() == null ? "" : web.getTitle());
            r.put("charge", charge);
            r.put("cadres", liste);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void appel(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JavaScriptReplyProxy cadre = cadres.get(call.getString("cadre", ""));
            if (web == null || cadre == null) {
                call.reject("Cadre disparu");
                return;
            }
            try {
                int n = ++numero;
                JSONObject m = new JSONObject().put("n", n).put("f", call.getString("fonction", "")).put("a", call.getString("args", "[]"));
                attente.put(n, call);
                cadre.postMessage(m.toString());
            } catch (JSONException e) {
                call.reject("Appel incomplet");
            }
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            fermer();
            call.resolve();
        });
    }

    private void fermeParLaPersonne() {
        fermer();
        notifyListeners("fermee", new JSObject());
    }

    private void fermer() {
        for (PluginCall c : new ArrayList<>(attente.values())) c.reject("Page fermée");
        attente.clear();
        cadres.clear();
        if (fenetre != null) fenetre.dismiss();
        fenetre = null;
        if (web != null) web.destroy();
        web = null;
    }

    @Override
    protected void handleOnDestroy() {
        fermer();
    }
}
