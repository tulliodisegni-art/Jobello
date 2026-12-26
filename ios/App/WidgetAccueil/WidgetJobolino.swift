import WidgetKit
import Security
import SwiftUI
import UIKit

// Widgets Jobolino sur l'écran d'accueil et l'écran verrouillé de l'iPhone : ta prochaine action, tes entretiens
// à venir et le nombre d'offres à trier. Les données viennent de l'appli (native.js → WidgetPont.swift) ; rien n'est
// lu sur internet. Les entretiens passés disparaissent d'eux-mêmes, même si l'appli n'est pas rouverte.

// ---------- commun aux widgets des 3 applis ----------
// Le widget et l'appli partagent un trousseau (Keychain) : groupe « AppGroupe » de Info.plist.
// (Pas de dossier partagé App Group : la signature d'Apple dans le nuage ne sait pas le créer.)
let groupeApp = Bundle.main.object(forInfoDictionaryKey: "AppGroupe") as? String ?? ""
func lireFichier(_ nom: String) -> Data? {
    let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "widget",
                            kSecAttrAccount as String: nom, kSecAttrAccessGroup as String: groupeApp,
                            kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
    var r: CFTypeRef?
    return SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess ? r as? Data : nil
}
func lireDonnees<T: Decodable>(_ type: T.Type) -> T? {
    guard let data = lireFichier("donnees.json") else { return nil }
    return try? JSONDecoder().decode(T.self, from: data)
}
func photo(_ nom: String?) -> UIImage? {
    guard let nom = nom, !nom.isEmpty, let data = lireFichier(nom) else { return nil }
    return UIImage(data: data)
}
func cleJour(_ d: Date) -> String {
    let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "fr_FR")
    f.dateFormat = "yyyy-MM-dd"; return f.string(from: d)
}
func lien(_ s: String) -> URL { URL(string: s) ?? URL(string: "about:blank")! }
extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255, opacity: alpha)
    }
}
extension View {
    // iOS 17 exige un fond déclaré avec containerBackground ; avant, un simple fond
    @ViewBuilder func fondWidget<V: View>(_ fond: V) -> some View {
        if #available(iOSApplicationExtension 17.0, *) { self.containerBackground(for: .widget) { fond } }
        else { self.background(fond) }
    }
}
extension WidgetConfiguration {
    func sansMarges() -> some WidgetConfiguration {
        if #available(iOSApplicationExtension 17.0, *) { return self.contentMarginsDisabled() }
        else { return self }
    }
}

// ---------- données ----------
struct ActionJob: Codable { var id: String; var titre: String; var sous: String?; var quand: String? }
struct EntretienJob: Codable, Hashable { var id: String; var societe: String; var poste: String?; var date: String; var heure: String?; var type: String? }
struct DonneesJob: Codable { var jour: String?; var action: ActionJob?; var entretiens: [EntretienJob]?; var offres: Int?; var vide: Bool? }
struct EntreeJob: TimelineEntry { let date: Date; let donnees: DonneesJob? }

let exempleJob = DonneesJob(jour: nil,
    action: ActionJob(id: "", titre: "Relancer Decathlon", sous: "Chef de projet digital", quand: "aujourd'hui"),
    entretiens: [EntretienJob(id: "", societe: "Valdémia Médical", poste: "Ingénieure conception", date: cleJour(Date().addingTimeInterval(86400)), heure: "10:00", type: "Visio")],
    offres: 3, vide: false)

func debut(_ e: EntretienJob) -> Date? {
    let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "fr_FR")
    f.dateFormat = "yyyy-MM-dd HH:mm"
    return f.date(from: e.date + " " + ((e.heure ?? "").isEmpty ? "23:00" : e.heure!))
}
// un entretien reste affiché jusqu'à une heure après son début
func aVenir(_ d: DonneesJob?, _ date: Date) -> [EntretienJob] {
    (d?.entretiens ?? []).filter { e in (debut(e).map { $0.addingTimeInterval(3600) > date }) ?? false }
}
func jourLisible(_ e: EntretienJob, _ maintenant: Date) -> String {
    guard let t = debut(e) else { return e.date }
    let cal = Calendar.current
    if cal.isDate(t, inSameDayAs: maintenant) { return "Aujourd'hui" }
    if let dm = cal.date(byAdding: .day, value: 1, to: maintenant), cal.isDate(t, inSameDayAs: dm) { return "Demain" }
    let f = DateFormatter(); f.locale = Locale(identifier: "fr_FR"); f.dateFormat = "EEEE d"
    let s = f.string(from: t); return s.prefix(1).uppercased() + s.dropFirst()
}
func heureLisible(_ e: EntretienJob) -> String {
    guard let h = e.heure, h.count >= 4 else { return "" }
    let p = h.split(separator: ":"); return p.count == 2 ? "\(Int(p[0]) ?? 0) h \(p[1])" : h
}

struct ProviderJob: TimelineProvider {
    func placeholder(in context: Context) -> EntreeJob { EntreeJob(date: Date(), donnees: exempleJob) }
    func getSnapshot(in context: Context, completion: @escaping (EntreeJob) -> Void) {
        let d = lireDonnees(DonneesJob.self)
        completion(EntreeJob(date: Date(), donnees: d == nil && context.isPreview ? exempleJob : d))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<EntreeJob>) -> Void) {
        let d = lireDonnees(DonneesJob.self), cal = Calendar.current, maintenant = Date()
        var dates: Set<Date> = [maintenant]
        for j in 1...3 { if let m = cal.date(byAdding: .day, value: j, to: cal.startOfDay(for: maintenant)) { dates.insert(m) } }
        for e in d?.entretiens ?? [] { if let t = debut(e)?.addingTimeInterval(3600), t > maintenant { dates.insert(t) } }
        let entrees = dates.sorted().map { EntreeJob(date: $0, donnees: d) }
        completion(Timeline(entries: entrees, policy: .atEnd))
    }
}

// ---------- apparence : les couleurs actuelles de Jobolino ----------
let jbBleu = Color(hex: 0x11557A), jbNuit = Color(hex: 0x0F3A5F), jbVert = Color(hex: 0x8FE3BF), jbVertFonce = Color(hex: 0x0E7A5A)
let jbViolet = Color(hex: 0x8E4FD8), jbFondClair = Color(hex: 0xF4F8F7), jbEncre = Color(hex: 0x0F2C40), jbGris = Color(hex: 0x4F6270)
func lienCand(_ id: String) -> URL { lien(id.isEmpty ? "jobolino://ouvrir" : "jobolino://candidature?id=" + (id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")) }
func texteOffres(_ n: Int) -> String { n == 0 ? "Aucune offre à trier" : n == 1 ? "1 offre à trier" : "\(n) offres à trier" }

struct VueJob: View {
    @Environment(\.widgetFamily) var famille
    let entree: EntreeJob

    var body: some View {
        if #available(iOSApplicationExtension 16.0, *), famille == .accessoryRectangular { verrouille }
        else if #available(iOSApplicationExtension 16.0, *), famille == .accessoryCircular { rond }
        else if famille == .systemMedium { moyen }
        else { petit }
    }

    var ents: [EntretienJob] { aVenir(entree.donnees, entree.date) }
    var offres: Int { entree.donnees?.offres ?? 0 }

    var moyen: some View {
        let a = entree.donnees?.action
        return HStack(alignment: .top, spacing: 12) {
            Link(destination: lienCand(a?.id ?? "")) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("TA PROCHAINE ACTION").font(.system(size: 10, weight: .bold)).foregroundColor(jbVert)
                    Text(a?.titre ?? (entree.donnees == nil ? "Ouvre Jobolino pour commencer" : "Tout est à jour"))
                        .font(.system(size: 18, weight: .heavy)).foregroundColor(.white).lineLimit(3).minimumScaleFactor(0.8).privacySensitive()
                    if let s = a?.sous, !s.isEmpty { Text(s).font(.system(size: 11)).foregroundColor(.white.opacity(0.75)).lineLimit(2).privacySensitive() }
                    Spacer(minLength: 0)
                    if let q = a?.quand, !q.isEmpty { Text(q.prefix(1).uppercased() + q.dropFirst()).font(.system(size: 12, weight: .bold)).foregroundColor(jbVert) }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            Rectangle().fill(Color.white.opacity(0.18)).frame(width: 1)
            VStack(alignment: .leading, spacing: 6) {
                Text("À VENIR").font(.system(size: 10, weight: .bold)).foregroundColor(.white.opacity(0.6))
                if ents.isEmpty {
                    Text("Pas d'entretien prévu").font(.system(size: 12)).foregroundColor(.white.opacity(0.75))
                }
                ForEach(ents.prefix(2), id: \.self) { e in
                    Link(destination: lienCand(e.id)) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Entretien " + e.societe).font(.system(size: 12.5, weight: .bold)).foregroundColor(.white).lineLimit(1).privacySensitive()
                            Text([jourLisible(e, entree.date), heureLisible(e)].filter { !$0.isEmpty }.joined(separator: ", "))
                                .font(.system(size: 11.5)).foregroundColor(.white.opacity(0.75)).lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
                Link(destination: lien("jobolino://offres")) {
                    Text(texteOffres(offres)).font(.system(size: 12, weight: .bold)).foregroundColor(jbVert)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .padding(14)
        .fondWidget(LinearGradient(colors: [jbNuit, jbBleu], startPoint: .topLeading, endPoint: .bottomTrailing))
    }

    var petit: some View {
        Group {
            if let e = ents.first {
                VStack(alignment: .leading, spacing: 2) {
                    Text("PROCHAIN ENTRETIEN").font(.system(size: 10, weight: .bold)).foregroundColor(jbBleu)
                    Text(jourLisible(e, entree.date)).font(.system(size: 26, weight: .heavy)).foregroundColor(jbViolet).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 4)
                    if !heureLisible(e).isEmpty { Text(heureLisible(e)).font(.system(size: 16, weight: .bold)).foregroundColor(jbEncre) }
                    Text(e.societe).font(.system(size: 13)).foregroundColor(jbGris).lineLimit(2).padding(.top, 2).privacySensitive()
                    Spacer(minLength: 0)
                    if offres > 0 { Text(texteOffres(offres)).font(.system(size: 11.5, weight: .bold)).foregroundColor(jbVertFonce) }
                }
                .widgetURL(lienCand(e.id))
            } else {
                let a = entree.donnees?.action
                VStack(alignment: .leading, spacing: 4) {
                    Text("PROCHAINE ACTION").font(.system(size: 10, weight: .bold)).foregroundColor(jbBleu)
                    Text(a?.titre ?? "Tout est à jour").font(.system(size: 17, weight: .heavy)).foregroundColor(jbEncre).lineLimit(4).minimumScaleFactor(0.8).privacySensitive()
                    Spacer(minLength: 0)
                    if offres > 0 { Text(texteOffres(offres)).font(.system(size: 11.5, weight: .bold)).foregroundColor(jbVertFonce) }
                }
                .widgetURL(lienCand(a?.id ?? ""))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(14)
        .fondWidget(jbFondClair)
    }

    var verrouille: some View {
        Group {
            if let e = ents.first {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Entretien " + [jourLisible(e, entree.date).lowercased(), heureLisible(e)].filter { !$0.isEmpty }.joined(separator: " ")).font(.system(size: 13, weight: .bold)).lineLimit(1)
                    Text(e.societe).font(.system(size: 14)).lineLimit(1).privacySensitive()
                    if offres > 0 { Text(texteOffres(offres)).font(.system(size: 12)).lineLimit(1) }
                }
                .widgetURL(lienCand(e.id))
            } else {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Prochaine action").font(.system(size: 13, weight: .bold))
                    Text(entree.donnees?.action?.titre ?? "Tout est à jour").font(.system(size: 14)).lineLimit(2).privacySensitive()
                }
                .widgetURL(lienCand(entree.donnees?.action?.id ?? ""))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .fondWidget(Color.clear)
    }

    var rond: some View {
        VStack(spacing: 0) {
            Text("\(offres)").font(.system(size: 22, weight: .bold))
            Text(offres > 1 ? "offres" : "offre").font(.system(size: 10))
        }
        .fondWidget(Color.clear)
        .widgetURL(lien("jobolino://offres"))
    }
}

struct WidgetJobolino: Widget {
    var familles: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) { return [.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular] }
        return [.systemSmall, .systemMedium]
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "JobolinoSuivi", provider: ProviderJob()) { e in VueJob(entree: e) }
            .configurationDisplayName("Ma recherche")
            .description("Ta prochaine action, tes entretiens et les offres à trier.")
            .supportedFamilies(familles)
            .sansMarges()
    }
}

@main
struct WidgetsJobolino: WidgetBundle {
    var body: some Widget { WidgetJobolino() }
}
