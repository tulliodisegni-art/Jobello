package fr.officinadisegni.jobolino;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Widget Jobolino (écran d'accueil Android) : ta prochaine action, tes entretiens à venir, les offres à trier.
 *  Mêmes données que le widget iPhone, écrites par WidgetPlugin. Les entretiens passés disparaissent seuls. */
public class WidgetAccueil extends AppWidgetProvider {

    static void majTous(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, WidgetAccueil.class));
        if (ids.length > 0) new WidgetAccueil().onUpdate(ctx, m, ids);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) {
        RemoteViews v = vue(ctx);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    private static JSONObject lire(Context ctx) {
        try {
            File f = new File(WidgetPlugin.dossier(ctx), "donnees.json");
            if (!f.exists()) return null;
            return new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
        } catch (Exception e) { return null; }
    }

    private static Date debut(JSONObject e) {
        try {
            String h = e.optString("heure", "");
            return new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.FRANCE).parse(e.optString("date") + " " + (h.isEmpty() ? "23:00" : h));
        } catch (Exception x) { return null; }
    }

    private static String jour(Date t) {
        Calendar a = Calendar.getInstance(), b = Calendar.getInstance();
        b.setTime(t);
        if (a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)) return "Aujourd'hui";
        a.add(Calendar.DAY_OF_YEAR, 1);
        if (a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)) return "Demain";
        String s = new SimpleDateFormat("EEEE d", Locale.FRANCE).format(t);
        return s.substring(0, 1).toUpperCase(Locale.FRANCE) + s.substring(1);
    }

    private static String heure(JSONObject e) {
        String h = e.optString("heure", "");
        String[] p = h.split(":");
        if (p.length != 2) return "";
        try { return Integer.parseInt(p[0]) + " h " + p[1]; } catch (Exception x) { return h; }
    }

    private static PendingIntent ouvrir(Context ctx, String chemin, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("jobolino://" + chemin), ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String cand(String id) { return id == null || id.isEmpty() ? "ouvrir" : "candidature?id=" + Uri.encode(id); }

    private static RemoteViews vue(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_accueil);
        JSONObject d = lire(ctx);
        JSONObject a = d == null ? null : d.optJSONObject("action");
        v.setTextViewText(R.id.w_titre, a != null ? a.optString("titre") : d == null ? "Ouvre Jobolino pour commencer" : "Tout est à jour");
        String sous = a != null ? a.optString("sous", "") : "", quand = a != null ? a.optString("quand", "") : "";
        v.setTextViewText(R.id.w_sous, sous);
        v.setViewVisibility(R.id.w_sous, sous.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.w_quand, quand.isEmpty() ? "" : quand.substring(0, 1).toUpperCase(Locale.FRANCE) + quand.substring(1));
        v.setOnClickPendingIntent(R.id.w_gauche, ouvrir(ctx, cand(a != null ? a.optString("id") : ""), 0));

        List<JSONObject> ents = new ArrayList<>();
        JSONArray l = d == null ? null : d.optJSONArray("entretiens");
        long maintenant = System.currentTimeMillis();
        if (l != null) for (int i = 0; i < l.length(); i++) {
            JSONObject e = l.optJSONObject(i);
            Date t = e == null ? null : debut(e);
            if (t != null && t.getTime() + 3600_000L > maintenant) ents.add(e);
        }
        int[][] lignes = {{R.id.w_ent1, R.id.w_ent1_quand}, {R.id.w_ent2, R.id.w_ent2_quand}};
        for (int i = 0; i < lignes.length; i++) {
            if (i < ents.size()) {
                JSONObject e = ents.get(i);
                String h = heure(e), q = jour(debut(e)) + (h.isEmpty() ? "" : ", " + h);
                v.setTextViewText(lignes[i][0], "Entretien " + e.optString("societe"));
                v.setTextViewText(lignes[i][1], q);
                v.setViewVisibility(lignes[i][0], View.VISIBLE);
                v.setViewVisibility(lignes[i][1], View.VISIBLE);
                v.setOnClickPendingIntent(lignes[i][0], ouvrir(ctx, cand(e.optString("id")), i + 1));
            } else {
                v.setViewVisibility(lignes[i][0], View.GONE);
                v.setViewVisibility(lignes[i][1], View.GONE);
            }
        }
        v.setViewVisibility(R.id.w_aucun, ents.isEmpty() ? View.VISIBLE : View.GONE);
        int n = d == null ? 0 : d.optInt("offres", 0);
        v.setTextViewText(R.id.w_offres, n == 0 ? "Aucune offre à trier" : n == 1 ? "1 offre à trier" : n + " offres à trier");
        v.setOnClickPendingIntent(R.id.w_offres, ouvrir(ctx, "offres", 9));
        return v;
    }
}
