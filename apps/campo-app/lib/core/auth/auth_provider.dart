import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'token_storage.dart';
import 'auth_service.dart';

final tokenStorageProvider = Provider<TokenStorage>((ref) => TokenStorage());

final authServiceProvider = Provider<AuthService>((ref) {
  return AuthService(ref.watch(tokenStorageProvider));
});

// Holds: null = loading, false = unauthenticated, true = authenticated
final authStateProvider = AsyncNotifierProvider<AuthNotifier, bool>(AuthNotifier.new);

class AuthNotifier extends AsyncNotifier<bool> {
  @override
  Future<bool> build() async {
    final svc = ref.read(authServiceProvider);
    return svc.isLoggedIn();
  }

  Future<void> login(String email, String senha) async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(() async {
      await ref.read(authServiceProvider).login(email, senha);
      return true;
    });
  }

  Future<void> logout() async {
    await ref.read(authServiceProvider).logout();
    state = const AsyncData(false);
  }
}

// Convenience: current user info
final currentUserProvider = FutureProvider((ref) async {
  final storage = ref.watch(tokenStorageProvider);
  final id = await storage.getUserId();
  if (id == null) return null;
  return {
    'id': id,
    'nome': await storage.getUserNome() ?? '',
    'email': await storage.getUserEmail() ?? '',
    'perfil': await storage.getUserPerfil() ?? '',
    'isAdmin': await storage.getIsAdmin(),
  };
});
