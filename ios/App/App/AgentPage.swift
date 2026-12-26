import UIKit
import WebKit
import Capacitor

// Candidature faite par le téléphone (telephone.js). @capacitor/inappbrowser ne sait ni injecter un script ni répondre :
// ce module ouvre une page dans une vue web à part, VISIBLE, sans aucun accès à Capacitor, et y exécute le script fourni
// dans chaque cadre, dans un « monde » isolé (la page de l'employeur ne le voit pas et ne peut pas le modifier).
// Tant que l'agent travaille, la page ne se touche pas : « Prendre la main » arrête l'agent et la rend à la personne.
@objc(AgentPagePlugin)
public class AgentPagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AgentPagePlugin"
    public let jsName = "AgentPage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "possible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "etat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]
    private var vue: AgentPageController?

    @objc func possible(_ call: CAPPluginCall) { call.resolve(["ok": true]) }

    @objc func open(_ call: CAPPluginCall) {
        guard let texte = call.getString("url"), let url = URL(string: texte), url.scheme?.lowercased() == "https",
              let script = call.getString("script") else { return call.reject("Adresse refusée") }
        let titre = call.getString("titre") ?? "Candidature"
        DispatchQueue.main.async {
            self.fermer {
                let v = AgentPageController(url: url, titre: titre, script: script)
                v.surPrise = { [weak self] in self?.notifyListeners("prise", data: [:]) }
                v.surFermeture = { [weak self] in
                    self?.notifyListeners("fermee", data: [:])
                    self?.fermer {}
                }
                // « overFullScreen » : la page de l'appli reste dans la fenêtre, son code continue de tourner
                v.modalPresentationStyle = .overFullScreen
                var haut = self.bridge?.viewController
                while let p = haut?.presentedViewController, !p.isBeingDismissed { haut = p }
                guard let h = haut else { return call.reject("Écran indisponible") }
                self.vue = v
                h.present(v, animated: true) { call.resolve() }
            }
        }
    }

    private func fermer(_ suite: @escaping () -> Void) {
        guard let v = vue else { return suite() }
        vue = nil
        v.liberer()
        if v.presentingViewController != nil { v.dismiss(animated: true, completion: suite) } else { suite() }
    }

    @objc func etat(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let v = self.vue, let web = v.web else { return call.reject("Page fermée") }
            call.resolve([
                "url": web.url?.absoluteString ?? "",
                "titre": web.title ?? "",
                "charge": !web.isLoading,
                "cadres": v.cadres.map { ["id": $0.id, "principal": $0.cadre.isMainFrame] as [String: Any] }
            ])
        }
    }

    @objc func appel(_ call: CAPPluginCall) {
        guard let id = call.getString("cadre"), let fonction = call.getString("fonction"), let args = call.getString("args") else {
            return call.reject("Appel incomplet")
        }
        DispatchQueue.main.async {
            guard let v = self.vue, let web = v.web, let c = v.cadres.first(where: { $0.id == id }) else { return call.reject("Cadre disparu") }
            web.callAsyncJavaScript("return await window.jbAppel(f, a)", arguments: ["f": fonction, "a": args], in: c.cadre, in: AgentPageController.monde) { resultat in
                switch resultat {
                case .success(let valeur): call.resolve(["valeur": valeur as? String ?? "null"])
                case .failure(let e): call.reject(e.localizedDescription)
                }
            }
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.fermer { call.resolve() } }
    }
}

final class AgentPageController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    static let monde = WKContentWorld.world(name: "jobolino")
    private(set) var web: WKWebView?
    private(set) var cadres: [(id: String, cadre: WKFrameInfo)] = []
    var surPrise: (() -> Void)?
    var surFermeture: (() -> Void)?
    private let url: URL
    private let script: String
    private let titre = UILabel()
    private let main = UIButton(type: .system)
    private let bouclier = UIView()

    init(url: URL, titre: String, script: String) {
        self.url = url
        self.script = script
        super.init(nibName: nil, bundle: nil)
        self.titre.text = titre + " · ton agent postule"
    }
    required init?(coder: NSCoder) { fatalError("non utilisé") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        let reglages = WKWebViewConfiguration()
        reglages.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: false, in: Self.monde))
        reglages.userContentController.add(self, contentWorld: Self.monde, name: "jbAgent")
        let page = WKWebView(frame: .zero, configuration: reglages)
        page.navigationDelegate = self
        page.uiDelegate = self
        web = page

        let fermer = UIButton(type: .system)
        fermer.setTitle("Fermer", for: .normal)
        fermer.addTarget(self, action: #selector(toucheFermer), for: .touchUpInside)
        main.setTitle("Prendre la main", for: .normal)
        main.titleLabel?.font = .boldSystemFont(ofSize: 16)
        main.addTarget(self, action: #selector(toucheMain), for: .touchUpInside)
        titre.font = .systemFont(ofSize: 13)
        titre.textAlignment = .center
        titre.numberOfLines = 2
        fermer.setContentCompressionResistancePriority(.required, for: .horizontal)
        main.setContentCompressionResistancePriority(.required, for: .horizontal)
        titre.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let barre = UIStackView(arrangedSubviews: [fermer, titre, main])
        barre.spacing = 10
        barre.alignment = .center

        for v in [barre, page, bouclier] as [UIView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        let zone = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            barre.topAnchor.constraint(equalTo: zone.topAnchor),
            barre.leadingAnchor.constraint(equalTo: zone.leadingAnchor, constant: 12),
            barre.trailingAnchor.constraint(equalTo: zone.trailingAnchor, constant: -12),
            barre.heightAnchor.constraint(equalToConstant: 48),
            page.topAnchor.constraint(equalTo: barre.bottomAnchor),
            page.leadingAnchor.constraint(equalTo: zone.leadingAnchor),
            page.trailingAnchor.constraint(equalTo: zone.trailingAnchor),
            page.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
            bouclier.topAnchor.constraint(equalTo: page.topAnchor),
            bouclier.leadingAnchor.constraint(equalTo: page.leadingAnchor),
            bouclier.trailingAnchor.constraint(equalTo: page.trailingAnchor),
            bouclier.bottomAnchor.constraint(equalTo: page.bottomAnchor)
        ])
        UIApplication.shared.isIdleTimerDisabled = true // écran verrouillé = appli quittée = agent arrêté
        page.load(URLRequest(url: url))
    }

    func liberer() {
        UIApplication.shared.isIdleTimerDisabled = false
        web?.stopLoading()
        web?.configuration.userContentController.removeAllScriptMessageHandlers()
        cadres = []
    }

    @objc private func toucheFermer() { surFermeture?() }

    @objc private func toucheMain() {
        bouclier.isHidden = true
        main.isHidden = true
        titre.text = "À toi : finis sur le site"
        UIApplication.shared.isIdleTimerDisabled = false
        surPrise?()
    }

    func userContentController(_ controleur: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let corps = message.body as? [String: Any], let id = corps["bonjour"] as? String else { return }
        if message.frameInfo.isMainFrame { cadres = [] } // nouvelle page : ses cadres arrivent après elle
        if cadres.count < 20 { cadres.append((id, message.frameInfo)) }
    }

    // la page reste en https ; aucun lien ne peut lancer une autre appli
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let schema = action.request.url?.scheme?.lowercased() ?? ""
        let principal = action.targetFrame?.isMainFrame ?? true
        decisionHandler(schema == "https" || schema == "about" || (!principal && (schema == "blob" || schema == "data")) ? .allow : .cancel)
    }

    // « nouvel onglet » : ouvert dans la même page
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if action.request.url?.scheme?.lowercased() == "https" { webView.load(action.request) }
        return nil
    }
}
