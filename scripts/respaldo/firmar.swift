// Solo firma peticiones del respaldo. Nunca muestra ni guarda la llave en un archivo.
import CryptoKit
import Foundation
import Security

func check(_ ok: Bool, _ message: String) {
    if !ok {
        FileHandle.standardError.write(Data((message+"\n").utf8))
        exit(1)
    }
}

let args = CommandLine.arguments
check(args.count == 3 && ["crear", "firmar", "publica"].contains(args[1]), "Revisar argumentos")
let project = args[2]
check(project.range(of: "^[a-z]{20}$", options:.regularExpression) != nil, "Proyecto incorrecto")
let base: [String:Any] = [
    kSecClass as String:kSecClassGenericPassword,
    kSecAttrService as String:"me.asmtech.respaldos.v1",
    kSecAttrAccount as String:project
]
var ring: SecKeychain?
let path = NSHomeDirectory() + "/Library/Keychains/login.keychain-db"
check(SecKeychainOpen(path, &ring) == errSecSuccess && ring != nil, "No se pudo abrir el llavero")
var find = base
find[kSecMatchSearchList as String] = [ring!]
find[kSecReturnData as String] = true
find[kSecMatchLimit as String] = kSecMatchLimitOne
var out: CFTypeRef?
let status = SecItemCopyMatching(find as CFDictionary, &out)
let key: Curve25519.Signing.PrivateKey
if status == errSecItemNotFound && args[1] == "crear" {
    key = Curve25519.Signing.PrivateKey()
    var item = base
    item[kSecValueData as String] = key.rawRepresentation
    item[kSecUseKeychain as String] = ring!
    let add = SecItemAdd(item as CFDictionary, nil)
    check(add == errSecSuccess, "Llavero no disponible (\(add))")
} else {
    check(status == errSecSuccess && out is Data, "Llavero no disponible (\(status))")
    key = try Curve25519.Signing.PrivateKey(rawRepresentation: out as! Data)
}
if args[1] == "firmar" {
    let msg = FileHandle.standardInput.readDataToEndOfFile()
    check(msg.count <= 8192 && msg.starts(with: Data(("respaldo-v1\n"+project+"\n").utf8)), "Solicitud incorrecta")
    print(try key.signature(for: msg).base64EncodedString())
} else {
    print(key.publicKey.rawRepresentation.base64EncodedString())
}
