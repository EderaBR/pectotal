import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class TokenStorage {
  static const _storage = FlutterSecureStorage();

  static const _keyAccessToken = 'agro_access_token';
  static const _keyRefreshToken = 'rtk';
  static const _keyUserId = 'user_id';
  static const _keyUserNome = 'user_nome';
  static const _keyUserEmail = 'user_email';
  static const _keyUserPerfil = 'user_perfil';
  static const _keyUserIsAdmin = 'user_is_admin';
  static const _keyBuAccess = 'bu_access';

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await Future.wait([
      _storage.write(key: _keyAccessToken, value: accessToken),
      _storage.write(key: _keyRefreshToken, value: refreshToken),
    ]);
  }

  Future<void> saveUser({
    required String id,
    required String nome,
    required String email,
    required String perfil,
    required bool isAdmin,
    required List<String> buAccess,
  }) async {
    await Future.wait([
      _storage.write(key: _keyUserId, value: id),
      _storage.write(key: _keyUserNome, value: nome),
      _storage.write(key: _keyUserEmail, value: email),
      _storage.write(key: _keyUserPerfil, value: perfil),
      _storage.write(key: _keyUserIsAdmin, value: isAdmin.toString()),
      _storage.write(key: _keyBuAccess, value: buAccess.join(',')),
    ]);
  }

  Future<String?> getAccessToken() => _storage.read(key: _keyAccessToken);
  Future<String?> getRefreshToken() => _storage.read(key: _keyRefreshToken);
  Future<String?> getUserId() => _storage.read(key: _keyUserId);
  Future<String?> getUserNome() => _storage.read(key: _keyUserNome);
  Future<String?> getUserEmail() => _storage.read(key: _keyUserEmail);
  Future<String?> getUserPerfil() => _storage.read(key: _keyUserPerfil);

  Future<bool> getIsAdmin() async {
    final v = await _storage.read(key: _keyUserIsAdmin);
    return v == 'true';
  }

  Future<void> clear() => _storage.deleteAll();
}
