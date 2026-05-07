import 'package:dio/dio.dart';
import '../config.dart';
import 'token_storage.dart';

class AuthService {
  final TokenStorage _storage;
  final Dio _coreDio;

  AuthService(this._storage)
      : _coreDio = Dio(BaseOptions(baseUrl: coreApiUrl));

  /// Login: core-api → bridgeToken → agronegocio-api accessToken
  Future<void> login(String email, String senha) async {
    // 1. Login no core-api
    final loginRes = await _coreDio.post('/auth/login', data: {
      'email': email,
      'senha': senha,
    });

    final bridgeToken = loginRes.data['bridgeToken'] as String;
    final user = loginRes.data['user'] as Map<String, dynamic>;
    final buAccess = (loginRes.data['buAccess'] as List<dynamic>)
        .map((e) => e.toString())
        .toList();

    // Extrai rtk do header Set-Cookie (fallback: ler do body se presente)
    String? rtk;
    final setCookie = loginRes.headers['set-cookie'];
    if (setCookie != null) {
      for (final cookie in setCookie) {
        if (cookie.startsWith('rtk=')) {
          rtk = cookie.split(';').first.substring(4);
          break;
        }
      }
    }

    // 2. Troca bridgeToken por BU access token na agronegocio-api
    final agroRes = await Dio(BaseOptions(baseUrl: agroApiUrl)).post(
      '/auth/token',
      options: Options(headers: {'Authorization': 'Bearer $bridgeToken'}),
    );
    final accessToken = agroRes.data['accessToken'] as String;
    final perfil = agroRes.data['perfil'] as String;

    // 3. Persistir
    await _storage.saveTokens(
      accessToken: accessToken,
      refreshToken: rtk ?? '',
    );
    await _storage.saveUser(
      id: user['id'] as String,
      nome: user['nome'] as String,
      email: user['email'] as String,
      perfil: perfil,
      isAdmin: user['isAdmin'] as bool? ?? false,
      buAccess: buAccess,
    );
  }

  /// Renova accessToken usando o refreshToken (rtk)
  Future<String?> refresh() async {
    try {
      final rtk = await _storage.getRefreshToken();
      if (rtk == null || rtk.isEmpty) return null;

      // Renova bridgeToken
      final refreshRes = await _coreDio.post(
        '/auth/refresh',
        options: Options(headers: {'Cookie': 'rtk=$rtk'}),
      );
      final bridgeToken = refreshRes.data['bridgeToken'] as String;

      // Troca por novo access token
      final agroRes = await Dio(BaseOptions(baseUrl: agroApiUrl)).post(
        '/auth/token',
        options: Options(headers: {'Authorization': 'Bearer $bridgeToken'}),
      );
      final accessToken = agroRes.data['accessToken'] as String;
      await _storage.saveTokens(
        accessToken: accessToken,
        refreshToken: rtk,
      );
      return accessToken;
    } catch (_) {
      return null;
    }
  }

  Future<void> logout() async {
    try {
      final rtk = await _storage.getRefreshToken();
      if (rtk != null && rtk.isNotEmpty) {
        await _coreDio.post(
          '/auth/logout',
          options: Options(headers: {'Cookie': 'rtk=$rtk'}),
        );
      }
    } catch (_) {}
    await _storage.clear();
  }

  Future<bool> isLoggedIn() async {
    final token = await _storage.getAccessToken();
    return token != null && token.isNotEmpty;
  }
}
