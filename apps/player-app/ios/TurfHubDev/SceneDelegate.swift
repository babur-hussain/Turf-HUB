internal import Expo
import UIKit
import GoogleSignIn

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    super.scene(scene, willConnectTo: session, options: connectionOptions)
    // Match the app splash background (#00180a) so UIKit never flashes an unstyled black window
    // on cold start, dark mode transitions, or iPad orientation changes.
    let splashGreen = UIColor(red: 0.0, green: 24.0 / 255.0, blue: 10.0 / 255.0, alpha: 1.0)
    window?.backgroundColor = splashGreen
    window?.rootViewController?.view.backgroundColor = splashGreen
  }

  override func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      if GIDSignIn.sharedInstance.handle(context.url) {
        return
      }
    }
    super.scene(scene, openURLContexts: URLContexts)
  }
}
