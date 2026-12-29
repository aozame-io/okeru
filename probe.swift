import CryptoKit
import Foundation
import LocalAuthentication
import Security

func say(_ name: String, _ value: Any) { print("\(name): \(value)"); fflush(stdout) }
var error: NSError?
say("password or finger", LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &error)); say(" why", error as Any)
error = nil
say("finger", LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)); say(" why", error as Any)
say("SecureEnclave", SecureEnclave.isAvailable)
let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, [.privateKeyUsage, .userPresence], nil)!
let plain = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .userPresence, nil)!
do {
  let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(accessControl: access)
  say("CryptoKit key", key.dataRepresentation.count)
  let again = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: key.dataRepresentation)
  say("CryptoKit key again", again.publicKey.rawRepresentation == key.publicKey.rawRepresentation)
  // No question may come up here: it must fail, for nobody has been asked
  let quiet = LAContext(); quiet.interactionNotAllowed = true
  let silent = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: key.dataRepresentation, authenticationContext: quiet)
  do { _ = try silent.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PrivateKey().publicKey); say("used without asking", "YES, it is not protected") }
  catch { say("used without asking", "refused \(error)") }
} catch { say("CryptoKit key", error) }
for permanent in [false, true] {
  var why: Unmanaged<CFError>?
  let attributes: [String: Any] = [
    kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeySizeInBits as String: 256,
    kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
    kSecPrivateKeyAttrs as String: [kSecAttrIsPermanent as String: permanent, kSecAttrApplicationTag as String: "io.example.probe".data(using: .utf8)!, kSecAttrAccessControl as String: access],
  ]
  if let key = SecKeyCreateRandomKey(attributes as CFDictionary, &why) {
    let all = SecKeyCopyAttributes(key) as? [String: Any] ?? [:]
    say("SecKey permanent=\(permanent)", all.keys.sorted())
    let open = SecKeyCopyPublicKey(key)!
    let way = SecKeyAlgorithm.eciesEncryptionCofactorVariableIVX963SHA256AESGCM
    let locked = SecKeyCreateEncryptedData(open, way, Data("secret".utf8) as CFData, &why)
    say(" locked without asking", locked != nil)
    if let token = all["toid"] as? Data {
      say(" token", token.count)
      let quiet = LAContext(); quiet.interactionNotAllowed = true
      let back: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeyClass as String: kSecAttrKeyClassPrivate, kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave, "toid": token, kSecUseAuthenticationContext as String: quiet]
      if let again = SecKeyCreateWithData(Data() as CFData, back as CFDictionary, &why) {
        say(" back from token", (SecKeyCopyExternalRepresentation(SecKeyCopyPublicKey(again)!, nil)! as Data) == (SecKeyCopyExternalRepresentation(open, nil)! as Data))
        let opened = SecKeyCreateDecryptedData(again, way, locked!, &why)
        say(" opened without asking", opened == nil ? "refused \(why!.takeRetainedValue())" : "YES, it is not protected")
      } else { say(" back from token", why!.takeRetainedValue()) }
    }
  } else { say("SecKey permanent=\(permanent)", why!.takeRetainedValue()) }
}
func add(_ name: String, _ more: [String: Any]) {
  let item: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "io.example.probe", kSecAttrAccount as String: name, kSecValueData as String: Data("secret".utf8)]
  let status = SecItemAdd(item.merging(more) { $1 } as CFDictionary, nil)
  say("keychain \(name)", "\(status) \(SecCopyErrorMessageString(status, nil) as Any)")
}
add("plain", [:])
add("with a question", [kSecAttrAccessControl as String: plain])
add("data protection", [kSecUseDataProtectionKeychain as String: true])
add("data protection with a question", [kSecUseDataProtectionKeychain as String: true, kSecAttrAccessControl as String: plain])
let done = DispatchSemaphore(value: 0)
Task {
  do { _ = try await LARightStore.shared.saveRight(LARight(), identifier: "probe", secret: Data("secret".utf8)); say("LARightStore", "saved") }
  catch { say("LARightStore", error) }
  done.signal()
}
say("LARightStore in time", done.wait(timeout: .now() + 20) == .success)
