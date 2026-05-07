import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config.dart';
import '../auth/token_storage.dart';
import '../auth/auth_service.dart';

final agroDioProvider = Provider<Dio>((ref) {
  final storage = ref.watch(Provider((ref) => TokenStorage()));
  final authService = ref.watch(Provider((ref) => AuthService(storage)));
  return _buildAgroDio(storage, authService);
});

Dio _buildAgroDio(TokenStorage storage, AuthService authService) {
  final dio = Dio(BaseOptions(baseUrl: agroApiUrl));

  // Attach access token on every request
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) async {
        final token = await storage.getAccessToken();
        if (token != null && token.isNotEmpty) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        handler.next(options);
      },
      onError: (error, handler) async {
        // On 401 try to refresh once
        if (error.response?.statusCode == 401) {
          final newToken = await authService.refresh();
          if (newToken != null) {
            final opts = error.requestOptions;
            opts.headers['Authorization'] = 'Bearer $newToken';
            try {
              final retryRes = await dio.fetch(opts);
              return handler.resolve(retryRes);
            } catch (e) {
              return handler.next(error);
            }
          }
        }
        handler.next(error);
      },
    ),
  );

  return dio;
}
