import Foundation
import React
import UIKit
import WebKit

@objc(TurfHubRecaptcha)
final class TurfHubRecaptcha: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UIAdaptivePresentationControllerDelegate {
  private var activeViewController: UIViewController?
  private var activeWebView: WKWebView?
  private var timeoutWorkItem: DispatchWorkItem?
  private var pendingResolve: RCTPromiseResolveBlock?
  private var pendingReject: RCTPromiseRejectBlock?
  private var safeDomain: String = "turfhub-28d92.firebaseapp.com"

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  private func sanitizeConfig(_ rawConfigJson: String) -> (String, String) {
    guard
      let data = rawConfigJson.data(using: .utf8),
      let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else {
      return ("turfhub-28d92.firebaseapp.com", "{}")
    }

    let rawDomain = (parsed["authDomain"] as? String) ?? "turfhub-28d92.firebaseapp.com"
    let cleaned = rawDomain.replacingOccurrences(of: "[^a-zA-Z0-9.-]", with: "", options: .regularExpression)
    let domain = cleaned.isEmpty ? "turfhub-28d92.firebaseapp.com" : cleaned

    var cleanObj: [String: Any] = [
      "apiKey": (parsed["apiKey"] as? String) ?? "",
      "authDomain": domain,
      "projectId": (parsed["projectId"] as? String) ?? "turfhub-28d92",
    ]
    if let appId = parsed["appId"] as? String, !appId.isEmpty {
      cleanObj["appId"] = appId
    }

    guard
      let cleanData = try? JSONSerialization.data(withJSONObject: cleanObj),
      let cleanString = String(data: cleanData, encoding: .utf8)
    else {
      return (domain, "{}")
    }
    return (domain, cleanString)
  }

  private func buildHtml(_ safeConfigJson: String) -> String {
    let escapedCfg = safeConfigJson.replacingOccurrences(of: "</", with: "<\\/")
    return """
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
      <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
      <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"></script>
      <style>
        html, body {
          margin: 0;
          padding: 0;
          width: 100%;
          height: 100%;
          background: #ffffff;
          font-family: -apple-system, BlinkMacSystemFont, sans-serif;
        }
        #status {
          padding: 16px;
          text-align: center;
          color: #4b5563;
          font-size: 13px;
        }
        #recaptcha-container {
          display: flex;
          justify-content: center;
          align-items: center;
          min-height: 80px;
        }
      </style>
    </head>
    <body>
      <div id="status">Completing security check...</div>
      <div id="recaptcha-container"></div>
      <script>
        var CFG = \(escapedCfg);
        var settled = false;
        var watcherId = null;
        var challengeShown = false;

        function postMsg(obj) {
          try {
            if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.TurfHubRecaptcha) {
              window.webkit.messageHandlers.TurfHubRecaptcha.postMessage(obj);
            }
          } catch (_) {}
        }

        function postToken(token) {
          if (settled || !token) return;
          settled = true;
          if (watcherId) clearInterval(watcherId);
          postMsg({ type: 'token', token: String(token) });
        }

        function postError(msg) {
          if (settled) return;
          settled = true;
          if (watcherId) clearInterval(watcherId);
          postMsg({ type: 'error', message: String(msg || 'Security verification failed.') });
        }

        function checkChallengeVisibility() {
          if (settled || challengeShown) return;
          var frames = document.querySelectorAll('iframe[src*="recaptcha"][src*="bframe"]');
          for (var i = 0; i < frames.length; i++) {
            var el = frames[i];
            var rect = el.getBoundingClientRect();
            var elStyle = window.getComputedStyle(el);
            var parentStyle = el.parentElement ? window.getComputedStyle(el.parentElement) : null;
            if (
              rect.width > 120 &&
              rect.height > 120 &&
              elStyle.visibility !== 'hidden' &&
              elStyle.display !== 'none' &&
              (!parentStyle || (parentStyle.visibility !== 'hidden' && parentStyle.opacity !== '0'))
            ) {
              challengeShown = true;
              var statusEl = document.getElementById('status');
              if (statusEl) statusEl.style.display = 'none';
              postMsg({ type: 'challenge_visible' });
              return;
            }
          }
        }

        function startWatcher() {
          watcherId = setInterval(checkChallengeVisibility, 200);
          if (window.MutationObserver && document.body) {
            new MutationObserver(checkChallengeVisibility).observe(document.body, {
              childList: true,
              subtree: true,
              attributes: true
            });
          }
        }

        window.addEventListener('DOMContentLoaded', function() {
          try {
            if (typeof firebase === 'undefined' || !firebase.auth) {
              postError('Unable to reach verification service. Check your internet connection.');
              return;
            }
            if (!firebase.apps.length) {
              firebase.initializeApp(CFG);
            }
            startWatcher();
            var verifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
              size: 'invisible',
              callback: function(token) {
                postToken(token);
              },
              'expired-callback': function() {
                postError('Security verification expired. Please try again.');
              }
            });
            verifier.render()
              .then(function() {
                return verifier.verify();
              })
              .then(function(token) {
                postToken(token);
              })
              .catch(function(err) {
                postError((err && err.message) ? err.message : 'Phone verification failed.');
              });
          } catch (e) {
            postError((e && e.message) ? e.message : 'Unable to start verification.');
          }
        });
      </script>
    </body>
    </html>
    """
  }

  private func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let keyWindow = scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? scenes.flatMap(\.windows).first
    var vc = keyWindow?.rootViewController
    while let presented = vc?.presentedViewController {
      vc = presented
    }
    return vc
  }

  private func cleanup() {
    timeoutWorkItem?.cancel()
    timeoutWorkItem = nil

    if let webView = activeWebView {
      webView.stopLoading()
      webView.navigationDelegate = nil
      webView.uiDelegate = nil
      webView.configuration.userContentController.removeScriptMessageHandler(forName: "TurfHubRecaptcha")
      webView.removeFromSuperview()
    }
    activeWebView = nil

    if let vc = activeViewController {
      vc.dismiss(animated: false)
    }
    activeViewController = nil
  }

  private func settleResolve(_ token: String) {
    guard let resolve = pendingResolve else { return }
    pendingResolve = nil
    pendingReject = nil
    cleanup()
    resolve(token)
  }

  private func settleReject(_ code: String, _ message: String) {
    guard let reject = pendingReject else { return }
    pendingResolve = nil
    pendingReject = nil
    cleanup()
    reject(code, message, nil)
  }

  @objc func cancelTapped() {
    settleReject("CANCELLED", "Phone verification was cancelled.")
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    settleReject("CANCELLED", "Phone verification was cancelled.")
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.name == "TurfHubRecaptcha", let body = message.body as? [String: Any] else { return }
    let type = body["type"] as? String ?? ""
    if type == "token", let token = body["token"] as? String, !token.isEmpty {
      settleResolve(token)
    } else if type == "error" {
      let msg = (body["message"] as? String) ?? "Security verification failed."
      settleReject("RECAPTCHA_ERROR", msg)
    } else if type == "challenge_visible" {
      timeoutWorkItem?.cancel()
      timeoutWorkItem = nil
      if let vc = activeViewController {
        vc.view.isUserInteractionEnabled = true
        UIView.animate(withDuration: 0.15) {
          vc.view.alpha = 1.0
        }
      }
    }
  }

  func webView(
    _ webView: WKWebView,
    decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let host = navigationAction.request.url?.host?.lowercased() ?? ""
    let allowed =
      host == safeDomain.lowercased() ||
      host == "www.google.com" ||
      host == "recaptcha.google.com" ||
      host == "www.gstatic.com" ||
      host.hasSuffix(".googleapis.com")
    decisionHandler(allowed ? .allow : .cancel)
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    settleReject("NETWORK_ERROR", "Unable to reach verification server. Please check your internet connection.")
  }

  @objc(verify:resolver:rejecter:)
  func verify(
    _ firebaseConfigJson: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let (domain, cleanConfigJson) = sanitizeConfig(firebaseConfigJson)

    DispatchQueue.main.async { [weak self] in
      guard let self else { return }

      if self.pendingReject != nil {
        self.settleReject("RESTARTED", "Verification restarted.")
      }

      guard let hostVc = self.topViewController() else {
        reject("NO_VIEW_CONTROLLER", "App screen is not ready for phone verification.", nil)
        return
      }

      self.safeDomain = domain
      self.pendingResolve = resolve
      self.pendingReject = reject

      let modalVc = UIViewController()
      modalVc.modalPresentationStyle = .overFullScreen
      modalVc.modalTransitionStyle = .crossDissolve
      modalVc.view.backgroundColor = UIColor.black.withAlphaComponent(0.55)
      modalVc.view.alpha = 0.0
      modalVc.view.isUserInteractionEnabled = false
      modalVc.presentationController?.delegate = self

      let card = UIView()
      card.backgroundColor = .white
      card.layer.cornerRadius = 16
      card.clipsToBounds = true
      card.translatesAutoresizingMaskIntoConstraints = false

      let header = UIView()
      header.backgroundColor = UIColor(red: 15/255, green: 23/255, blue: 42/255, alpha: 1)
      header.translatesAutoresizingMaskIntoConstraints = false

      let titleLabel = UILabel()
      titleLabel.text = "Security Verification"
      titleLabel.textColor = .white
      titleLabel.font = UIFont.systemFont(ofSize: 15, weight: .semibold)
      titleLabel.translatesAutoresizingMaskIntoConstraints = false

      let cancelButton = UIButton(type: .system)
      cancelButton.setTitle("Cancel", for: .normal)
      cancelButton.setTitleColor(UIColor(red: 203/255, green: 213/255, blue: 225/255, alpha: 1), for: .normal)
      cancelButton.addTarget(self, action: #selector(self.cancelTapped), for: .touchUpInside)
      cancelButton.translatesAutoresizingMaskIntoConstraints = false

      header.addSubview(titleLabel)
      header.addSubview(cancelButton)

      let config = WKWebViewConfiguration()
      config.userContentController.add(self, name: "TurfHubRecaptcha")
      let webView = WKWebView(frame: .zero, configuration: config)
      webView.navigationDelegate = self
      webView.uiDelegate = self
      webView.backgroundColor = .white
      webView.translatesAutoresizingMaskIntoConstraints = false

      card.addSubview(header)
      card.addSubview(webView)
      modalVc.view.addSubview(card)

      NSLayoutConstraint.activate([
        card.centerXAnchor.constraint(equalTo: modalVc.view.centerXAnchor),
        card.centerYAnchor.constraint(equalTo: modalVc.view.centerYAnchor),
        card.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
        card.widthAnchor.constraint(equalTo: modalVc.view.widthAnchor, multiplier: 0.92),
        card.heightAnchor.constraint(lessThanOrEqualToConstant: 560),
        card.heightAnchor.constraint(equalTo: modalVc.view.heightAnchor, multiplier: 0.78),

        header.topAnchor.constraint(equalTo: card.topAnchor),
        header.leadingAnchor.constraint(equalTo: card.leadingAnchor),
        header.trailingAnchor.constraint(equalTo: card.trailingAnchor),
        header.heightAnchor.constraint(equalToConstant: 46),

        titleLabel.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
        titleLabel.centerYAnchor.constraint(equalTo: header.centerYAnchor),

        cancelButton.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -14),
        cancelButton.centerYAnchor.constraint(equalTo: header.centerYAnchor),

        webView.topAnchor.constraint(equalTo: header.bottomAnchor),
        webView.leadingAnchor.constraint(equalTo: card.leadingAnchor),
        webView.trailingAnchor.constraint(equalTo: card.trailingAnchor),
        webView.bottomAnchor.constraint(equalTo: card.bottomAnchor),
      ])

      self.activeViewController = modalVc
      self.activeWebView = webView

      let workItem = DispatchWorkItem { [weak self] in
        self?.settleReject("TIMEOUT", "Security verification timed out. Please try again.")
      }
      self.timeoutWorkItem = workItem
      DispatchQueue.main.asyncAfter(deadline: .now() + 20.0, execute: workItem)

      hostVc.present(modalVc, animated: false) {
        let baseUrl = URL(string: "https://\(domain)/")
        webView.loadHTMLString(self.buildHtml(cleanConfigJson), baseURL: baseUrl)
      }
    }
  }
}
