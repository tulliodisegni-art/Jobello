import UIKit
import WebKit
import UniformTypeIdentifiers
import Security

// « Partager › Jobolino » (LinkedIn, Indeed, Safari, Notes…) : une fenêtre par-dessus l'appli d'où l'on partage.
// On reste dans l'appli d'origine : Apple ne permet pas à une extension « Partager » d'ouvrir son appli.
// 24/12/2026 (demande de Tullio, « pareil que Mijonote ») : la fenêtre montre la vraie page de Jobolino.
// - Les fichiers web de l'appli sont copiés dans l'extension (dossier « public », ressource de la cible Partage dans
//   project.pbxproj) et servis à l'adresse capacitor://localhost, la même que dans l'appli (la fonction « ia » de Supabase
//   n'accepte que les origines de l'appli et du site).
// - La page (native.js, mode window.JB_FENETRE) reçoit le lien comme l'appli : « Postuler à cette offre ? », puis le dossier
//   se prépare (en direct quand l'offre est connue, sinon chez Claude sur le serveur). Tout est écrit tout de suite sur le compte.
// - Il lui faut sa PROPRE session du compte : l'appli connectée la demande à la fonction « fenetre » de la base et la range
//   dans le trousseau partagé (service « partage-session », WidgetPont.swift). Jamais celle de l'appli : quand la page la
//   renouvelle, la rotation des jetons de Supabase déconnecterait l'appli. La page nous rend la session renouvelée.
// - Sans session (pas encore connecté dans l'appli, ou fonction pas encore en ligne) ou sans les fichiers web (ancien build) :
//   la petite fenêtre d'avant, le lien est gardé pour la prochaine ouverture de Jobolino.
class ShareViewController: UIViewController, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    private var texte = ""
    private let carte = UIView()
    private let barre = UIView()
    private let titre = UILabel()
    private let bFermer = UIButton(type: .system)
    private let roue = UIActivityIndicatorView(style: .medium)
    private let message = UILabel()
    private let bEnregistrer = UIButton(type: .system)
    private var web: WKWebView?
    private var lu = false
    private var fini = false
    // 25/12/2026 (4e passe) : la personne a répondu à la question (ou le lien est déjà gardé)
    private var repondu = false

    private var groupe: String { Bundle.main.object(forInfoDictionaryKey: "AppGroupe") as? String ?? "" }
    private var session: String? {
        guard let d = lire("partage-session", "session"), let s = String(data: d, encoding: .utf8),
              let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any], o["refresh_token"] is String,
              let u = o["user"] as? [String: Any], u["id"] is String else { return nil }
        return s
    }
    private var racine: URL? {
        guard let u = Bundle.main.url(forResource: "public", withExtension: nil),
              FileManager.default.fileExists(atPath: u.appendingPathComponent("index.html").path) else { return nil }
        return u
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.black.withAlphaComponent(0.35)

        carte.backgroundColor = .systemBackground
        carte.layer.cornerRadius = 18
        carte.clipsToBounds = true
        carte.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(carte)

        titre.text = "Ajouter à Jobolino"
        titre.font = .systemFont(ofSize: 17, weight: .bold)
        titre.textColor = .label
        bFermer.setTitle("Fermer", for: .normal)
        bFermer.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        bFermer.addTarget(self, action: #selector(fermer), for: .touchUpInside)
        roue.hidesWhenStopped = true
        message.font = .systemFont(ofSize: 15)
        message.textColor = .secondaryLabel
        message.numberOfLines = 0
        message.textAlignment = .center
        message.text = "Lecture du partage…"
        bEnregistrer.setTitle("Enregistrer", for: .normal)
        bEnregistrer.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        bEnregistrer.backgroundColor = .systemBlue
        bEnregistrer.setTitleColor(.white, for: .normal)
        bEnregistrer.layer.cornerRadius = 12
        bEnregistrer.isHidden = true
        bEnregistrer.addTarget(self, action: #selector(garderSeulement), for: .touchUpInside)

        [barre, titre, bFermer, roue, message, bEnregistrer].forEach { $0.translatesAutoresizingMaskIntoConstraints = false }
        carte.addSubview(barre)
        barre.addSubview(titre)
        barre.addSubview(bFermer)
        carte.addSubview(roue)
        carte.addSubview(message)
        carte.addSubview(bEnregistrer)

        NSLayoutConstraint.activate([
            carte.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            carte.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            carte.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            carte.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
            barre.topAnchor.constraint(equalTo: carte.topAnchor),
            barre.leadingAnchor.constraint(equalTo: carte.leadingAnchor),
            barre.trailingAnchor.constraint(equalTo: carte.trailingAnchor),
            barre.heightAnchor.constraint(equalToConstant: 52),
            titre.leadingAnchor.constraint(equalTo: barre.leadingAnchor, constant: 18),
            titre.centerYAnchor.constraint(equalTo: barre.centerYAnchor),
            bFermer.trailingAnchor.constraint(equalTo: barre.trailingAnchor, constant: -16),
            bFermer.centerYAnchor.constraint(equalTo: barre.centerYAnchor),
            titre.trailingAnchor.constraint(lessThanOrEqualTo: bFermer.leadingAnchor, constant: -12),
            roue.centerXAnchor.constraint(equalTo: carte.centerXAnchor),
            roue.topAnchor.constraint(equalTo: barre.bottomAnchor, constant: 40),
            message.topAnchor.constraint(equalTo: roue.bottomAnchor, constant: 14),
            message.leadingAnchor.constraint(equalTo: carte.leadingAnchor, constant: 24),
            message.trailingAnchor.constraint(equalTo: carte.trailingAnchor, constant: -24),
            bEnregistrer.topAnchor.constraint(equalTo: message.bottomAnchor, constant: 20),
            bEnregistrer.leadingAnchor.constraint(equalTo: carte.leadingAnchor, constant: 24),
            bEnregistrer.trailingAnchor.constraint(equalTo: carte.trailingAnchor, constant: -24),
            bEnregistrer.heightAnchor.constraint(equalToConstant: 50),
        ])
        roue.startAnimating()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if lu { return }
        lu = true
        // Sans session (déconnecté, compte supprimé) : rien de la page précédente ne reste dans le stockage de l'extension
        if session == nil {
            WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: Date.distantPast, completionHandler: {})
        }
        Task { @MainActor in
            self.texte = await self.lirePartage()
            if self.texte.isEmpty {
                self.roue.stopAnimating()
                self.message.text = "Rien à ajouter dans ce partage : partage la page de l'offre elle-même."
                return
            }
            if let r = self.racine, let s = self.session { self.ouvrirPage(r, s) } else {
                // ancien fonctionnement : on garde le lien, l'appli le lit à sa prochaine ouverture
                self.roue.stopAnimating()
                self.message.text = self.texte
                self.bEnregistrer.isHidden = false
            }
        }
    }

    // ---------- la page de l'appli ----------
    private func ouvrirPage(_ racine: URL, _ session: String) {
        let conf = WKWebViewConfiguration()
        conf.setURLSchemeHandler(Fichiers(racine: racine), forURLScheme: "capacitor")
        let c = WKUserContentController()
        c.add(Relais(self), name: "fenetre")
        c.addUserScript(WKUserScript(source: preparation(session), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        conf.userContentController = c
        conf.allowsInlineMediaPlayback = true
        let w = WKWebView(frame: .zero, configuration: conf)
        w.isOpaque = false
        w.backgroundColor = .clear
        w.scrollView.backgroundColor = .clear
        w.uiDelegate = self
        w.navigationDelegate = self
        w.alpha = 0
        w.translatesAutoresizingMaskIntoConstraints = false
        carte.insertSubview(w, belowSubview: roue)
        NSLayoutConstraint.activate([
            w.topAnchor.constraint(equalTo: barre.bottomAnchor),
            w.leadingAnchor.constraint(equalTo: carte.leadingAnchor),
            w.trailingAnchor.constraint(equalTo: carte.trailingAnchor),
            w.bottomAnchor.constraint(equalTo: carte.bottomAnchor),
        ])
        web = w
        var u = URLComponents()
        u.scheme = "capacitor"
        u.host = "localhost"
        u.path = "/index.html"
        u.queryItems = [URLQueryItem(name: "texte", value: texte)]
        guard let url = u.url else { return }
        w.load(URLRequest(url: url))
    }

    // Avant tout script de la page : le mode fenêtre et la session de la fenêtre. La page ne garde la sienne que si elle est
    // du même compte et plus récente (expires_at) : une session d'avant une reconnexion est remplacée par celle du trousseau.
    private func preparation(_ session: String) -> String {
        let js = (try? JSONSerialization.data(withJSONObject: [session], options: [])).flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        return """
        window.JB_FENETRE = { v: 1 };
        (function (l) { try {
          var s = l[0], k = "jobello.auth", n = JSON.parse(s), a = null;
          try { a = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) {}
          if (!(a && a.user && n.user && a.user.id === n.user.id && a.refresh_token && a.expires_at > n.expires_at)) localStorage.setItem(k, s);
        } catch (e) {} })(\(js));
        """
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        roue.stopAnimating()
        message.isHidden = true
        UIView.animate(withDuration: 0.2) { webView.alpha = 1 }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { pageRatee() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { pageRatee() }
    private func pageRatee() {
        if fini { return }
        web?.removeFromSuperview()
        web = nil
        roue.stopAnimating()
        message.isHidden = false
        message.text = texte
        bEnregistrer.isHidden = false
    }

    // On reste sur la page de l'appli : un lien vers ailleurs (site d'un resto…) ne s'ouvre pas dans la fenêtre.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let s = action.request.url?.scheme ?? ""
        decisionHandler(s == "capacitor" || s == "about" || s == "blob" || s == "data" || action.targetFrame?.isMainFrame == false ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

    // confirm() et alert() de la page
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    // ---------- ce que la page nous donne (native.js › mode fenêtre) ----------
    func userContentController(_ userContentController: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let o = m.body as? [String: Any], let type = o["type"] as? String else { return }
        switch type {
        case "session":
            // la page a renouvelé (ou perdu) sa session : on la garde pour la prochaine fenêtre
            let v = o["valeur"] as? String ?? ""
            if v.isEmpty { ecrireSession(nil) }
            else if v.utf8.count < 20_000, let d = v.data(using: .utf8), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                    j["refresh_token"] is String { ecrireSession(d) }
        case "repondu":
            repondu = true
        case "fin":
            repondu = true
            let t = o["message"] as? String ?? ""
            if t.isEmpty { fin() } else { termine(t) }
        default: break
        }
    }

    private func ecrireSession(_ d: Data?) {
        if groupe.isEmpty { return }
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "partage-session",
                                kSecAttrAccessGroup as String: groupe, kSecAttrAccount as String: "session"]
        guard let d = d else { SecItemDelete(q as CFDictionary); return }
        if SecItemUpdate(q as CFDictionary, [kSecValueData as String: d] as CFDictionary) != errSecSuccess {
            var a = q
            a[kSecValueData as String] = d
            a[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(a as CFDictionary, nil)
        }
    }

    // Réponse donnée dans la page (ou lien gardé) : on le dit, puis la fenêtre se ferme.
    private func termine(_ texteOk: String?) {
        fini = true
        let voile = UIView()
        voile.backgroundColor = .systemBackground
        voile.translatesAutoresizingMaskIntoConstraints = false
        let l = UILabel()
        l.numberOfLines = 0
        l.textAlignment = .center
        l.translatesAutoresizingMaskIntoConstraints = false
        let a = NSMutableAttributedString(string: (texteOk ?? "Pas pu l'enregistrer") + "\n",
                                          attributes: [.font: UIFont.systemFont(ofSize: 20, weight: .bold), .foregroundColor: UIColor.label])
        a.append(NSAttributedString(string: texteOk != nil ? "Tu le retrouves dans Jobolino." : "Copie le lien de l'offre, puis colle-le dans Jobolino.",
                                    attributes: [.font: UIFont.systemFont(ofSize: 15), .foregroundColor: UIColor.secondaryLabel]))
        l.attributedText = a
        voile.addSubview(l)
        carte.addSubview(voile)
        NSLayoutConstraint.activate([
            voile.topAnchor.constraint(equalTo: barre.bottomAnchor), voile.bottomAnchor.constraint(equalTo: carte.bottomAnchor),
            voile.leadingAnchor.constraint(equalTo: carte.leadingAnchor), voile.trailingAnchor.constraint(equalTo: carte.trailingAnchor),
            l.centerYAnchor.constraint(equalTo: voile.centerYAnchor, constant: -60),
            l.leadingAnchor.constraint(equalTo: voile.leadingAnchor, constant: 28), l.trailingAnchor.constraint(equalTo: voile.trailingAnchor, constant: -28),
        ])
        if texteOk != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.6) { [weak self] in self?.fin() }
        }
    }

    // ---------- trousseau partagé avec l'appli ----------
    private func lire(_ service: String, _ nom: String) -> Data? {
        if groupe.isEmpty { return nil }
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccessGroup as String: groupe, kSecAttrAccount as String: nom,
                                kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var r: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess ? r as? Data : nil
    }

    // Rangé sous le service « partage » (le widget, lui, utilise « widget ») ; le nom commence par l'heure pour garder l'ordre.
    private func garder(_ t: String) -> String? {
        if groupe.isEmpty { return nil }
        let nom = String(format: "%013.0f", Date().timeIntervalSince1970 * 1000) + "-" + UUID().uuidString.prefix(8)
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "partage",
                                kSecAttrAccessGroup as String: groupe, kSecAttrAccount as String: nom,
                                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
                                kSecValueData as String: Data(t.utf8)]
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess ? nom : nil
    }

    private func lirePartage() async -> String {
        var morceaux: [String] = []
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        for item in items {
            if let t = item.attributedContentText?.string, !t.isEmpty { morceaux.append(t) }
            for p in item.attachments ?? [] {
                if p.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                   let v = try? await p.loadItem(forTypeIdentifier: UTType.url.identifier) {
                    if let u = v as? URL { morceaux.append(u.absoluteString) }
                    else if let s = v as? String { morceaux.append(s) }
                } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                          let v = try? await p.loadItem(forTypeIdentifier: UTType.plainText.identifier) {
                    if let s = v as? String { morceaux.append(s) }
                    else if let d = v as? Data, let s = String(data: d, encoding: .utf8) { morceaux.append(s) }
                }
            }
        }
        // sans doublon (Instagram donne souvent le lien deux fois : texte + pièce jointe)
        var vus = Set<String>(), propre: [String] = []
        for m in morceaux {
            let t = m.trimmingCharacters(in: .whitespacesAndNewlines)
            if t.isEmpty || vus.contains(t) || propre.contains(where: { $0.contains(t) }) { continue }
            vus.insert(t); propre.append(t)
        }
        return String(propre.joined(separator: "\n").prefix(6000))
    }

    // Sans la page (ancien build, page qui ne s'ouvre pas) : on garde le lien, comme avant.
    @objc private func garderSeulement() {
        bEnregistrer.isHidden = true
        termine(garder(texte) != nil ? "Offre gardée ✓ Elle sera lue à la prochaine ouverture de Jobolino." : nil)
    }

    // Fermer : pendant « Préparer mon dossier » (fait dans la page), on prévient d'abord qu'il s'arrêtera.
    @objc private func fermer() {
        guard let w = web, !fini else { fin(); return }
        w.evaluateJavaScript("window.jbFenetreOccupe ? window.jbFenetreOccupe() : false") { [weak self] r, _ in
            guard let self = self else { return }
            if (r as? Bool) != true { self.fin(); return }
            let a = UIAlertController(title: "Ton dossier se prépare", message: "Si tu fermes maintenant, la préparation s'arrête. Tu pourras la relancer dans Jobolino.", preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Attendre", style: .cancel))
            a.addAction(UIAlertAction(title: "Fermer", style: .destructive) { _ in self.fin() })
            self.present(a, animated: true)
        }
    }

    // Fenêtre fermée sans réponse (« Fermer », glissement, réseau coupé, session refusée) : le lien est gardé pour l'appli.
    private func garderSiSansReponse() {
        if repondu || fini || texte.isEmpty { return }
        repondu = garder(texte) != nil
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if presentedViewController == nil { garderSiSansReponse() }
    }

    private func fin() {
        garderSiSansReponse()
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "fenetre")
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}

// Le contrôleur de contenu garde son destinataire : on passe par un relais faible pour ne pas retenir la fenêtre.
private final class Relais: NSObject, WKScriptMessageHandler {
    weak var cible: WKScriptMessageHandler?
    init(_ c: WKScriptMessageHandler) { cible = c }
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { cible?.userContentController(u, didReceive: m) }
}

// Sert les fichiers de l'appli copiés dans l'extension, à l'adresse capacitor://localhost/…
private final class Fichiers: NSObject, WKURLSchemeHandler {
    let racine: URL
    init(racine: URL) { self.racine = racine.standardizedFileURL }

    func webView(_ webView: WKWebView, start t: WKURLSchemeTask) {
        guard let u = t.request.url else { t.didFailWithError(URLError(.badURL)); return }
        var chemin = u.path
        if chemin.isEmpty || chemin == "/" { chemin = "/index.html" }
        let f = racine.appendingPathComponent(String(chemin.drop(while: { $0 == "/" }))).standardizedFileURL
        guard f.path.hasPrefix(racine.path + "/"), let d = try? Data(contentsOf: f) else {
            let r = HTTPURLResponse(url: u, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!
            t.didReceive(r); t.didReceive(Data()); t.didFinish()
            return
        }
        let r = HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1",
                                headerFields: ["Content-Type": Fichiers.type(f.pathExtension), "Content-Length": String(d.count), "Cache-Control": "no-cache"])!
        t.didReceive(r)
        t.didReceive(d)
        t.didFinish()
    }
    func webView(_ webView: WKWebView, stop t: WKURLSchemeTask) {}

    static func type(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        default: return "application/octet-stream"
        }
    }
}
