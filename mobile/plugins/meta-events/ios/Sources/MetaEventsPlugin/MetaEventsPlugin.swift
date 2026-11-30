import Capacitor
import FacebookCore
import UIKit

/// Meta (Facebook) app events. The SDK reads the app ID and client token
/// from Info.plist (FacebookAppID, FacebookClientToken) and, once started
/// here, logs installs and launches by itself. The website hands over the
/// rest (sign-ups, a finished profile) through `log`.
@objc(MetaEventsPlugin)
public class MetaEventsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MetaEventsPlugin"
    public let jsName = "MetaEvents"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "log", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        // The bridge loads while the app is launching, before it first
        // becomes active, so the SDK still sees (and logs) this launch.
        DispatchQueue.main.async {
            ApplicationDelegate.shared.application(UIApplication.shared, didFinishLaunchingWithOptions: nil)
        }
    }

    @objc func log(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else {
            return call.reject("An event needs a name")
        }
        var parameters: [AppEvents.ParameterName: Any] = [:]
        for (key, value) in call.getObject("params") ?? [:] {
            if let text = value as? String {
                parameters[AppEvents.ParameterName(key)] = text
            } else if let number = value as? NSNumber {
                parameters[AppEvents.ParameterName(key)] = number
            }
        }
        DispatchQueue.main.async {
            AppEvents.shared.logEvent(AppEvents.Name(name), parameters: parameters)
            call.resolve()
        }
    }
}
