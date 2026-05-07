import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'core/auth/auth_provider.dart';
import 'features/auth/login_screen.dart';
import 'features/home/home_screen.dart';
import 'features/manejo/manejo_list_screen.dart';
import 'features/manejo/manejo_form_screen.dart';
import 'features/lotes/lotes_list_screen.dart';
import 'features/lotes/lote_detail_screen.dart';
import 'features/animais/animais_list_screen.dart';
import 'features/animais/animal_detail_screen.dart';
import 'features/estoque/estoque_list_screen.dart';
import 'features/estoque/estoque_movimentacoes_screen.dart';
import 'features/fabrica/formulacoes_list_screen.dart';
import 'features/fabrica/ordens_list_screen.dart';

final _rootNavigatorKey = GlobalKey<NavigatorState>();
final _shellNavigatorKey = GlobalKey<NavigatorState>();

final routerProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authStateProvider);

  return GoRouter(
    navigatorKey: _rootNavigatorKey,
    initialLocation: '/',
    redirect: (context, state) {
      // While auth is loading, stay put
      if (authState.isLoading) return null;

      final isLoggedIn = authState.valueOrNull ?? false;
      final isOnLogin = state.matchedLocation == '/login';

      if (!isLoggedIn && !isOnLogin) return '/login';
      if (isLoggedIn && isOnLogin) return '/';
      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (_, __) => const LoginScreen(),
      ),
      ShellRoute(
        navigatorKey: _shellNavigatorKey,
        builder: (context, state, child) => AppScaffold(child: child),
        routes: [
          GoRoute(path: '/', builder: (_, __) => const HomeScreen()),
          GoRoute(
            path: '/manejo',
            builder: (_, __) => const ManejoListScreen(),
            routes: [
              GoRoute(
                path: 'novo',
                parentNavigatorKey: _rootNavigatorKey,
                builder: (_, __) => const ManejoFormScreen(),
              ),
            ],
          ),
          GoRoute(
            path: '/lotes',
            builder: (_, __) => const LotesListScreen(),
            routes: [
              GoRoute(
                path: ':id',
                parentNavigatorKey: _rootNavigatorKey,
                builder: (_, state) => LoteDetailScreen(id: state.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/animais',
            builder: (_, __) => const AnimaisListScreen(),
            routes: [
              GoRoute(
                path: ':id',
                parentNavigatorKey: _rootNavigatorKey,
                builder: (_, state) => AnimalDetailScreen(id: state.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/estoque',
            builder: (_, __) => const EstoqueListScreen(),
            routes: [
              GoRoute(
                path: ':id/movimentacoes',
                parentNavigatorKey: _rootNavigatorKey,
                builder: (_, state) =>
                    EstoqueMovimentacoesScreen(id: state.pathParameters['id']!),
              ),
            ],
          ),
          GoRoute(
            path: '/fabrica',
            builder: (_, __) => const FormulacoesListScreen(),
          ),
          GoRoute(
            path: '/ordens',
            builder: (_, __) => const OrdensListScreen(),
          ),
        ],
      ),
    ],
  );
});

class EderaApp extends ConsumerWidget {
  const EderaApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    return MaterialApp.router(
      title: 'Edera Campo',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF2D5016),
          brightness: Brightness.light,
        ),
        fontFamily: 'Roboto',
        scaffoldBackgroundColor: const Color(0xFFF4F6F0),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF2D5016),
          foregroundColor: Colors.white,
          elevation: 0,
          centerTitle: false,
          titleTextStyle: TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w600,
            color: Colors.white,
          ),
        ),
        bottomNavigationBarTheme: const BottomNavigationBarThemeData(
          selectedItemColor: Color(0xFF2D5016),
          unselectedItemColor: Color(0xFF9CA3AF),
          backgroundColor: Colors.white,
          type: BottomNavigationBarType.fixed,
          selectedLabelStyle: TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
          unselectedLabelStyle: TextStyle(fontSize: 11),
          elevation: 8,
        ),
      ),
      routerConfig: router,
    );
  }
}

class AppScaffold extends ConsumerStatefulWidget {
  final Widget child;
  const AppScaffold({super.key, required this.child});

  @override
  ConsumerState<AppScaffold> createState() => _AppScaffoldState();
}

class _AppScaffoldState extends ConsumerState<AppScaffold> {
  int _currentIndex = 0;

  static const _tabs = [
    (path: '/', icon: Icons.home_outlined, activeIcon: Icons.home, label: 'Início'),
    (path: '/manejo', icon: Icons.assignment_outlined, activeIcon: Icons.assignment, label: 'Manejo'),
    (path: '/lotes', icon: Icons.groups_outlined, activeIcon: Icons.groups, label: 'Lotes'),
    (path: '/animais', icon: Icons.pets_outlined, activeIcon: Icons.pets, label: 'Animais'),
    (path: '/estoque', icon: Icons.inventory_2_outlined, activeIcon: Icons.inventory_2, label: 'Estoque'),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: widget.child,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (i) {
          setState(() => _currentIndex = i);
          context.go(_tabs[i].path);
        },
        items: _tabs
            .map((t) => BottomNavigationBarItem(
                  icon: Icon(t.icon),
                  activeIcon: Icon(t.activeIcon),
                  label: t.label,
                ))
            .toList(),
      ),
    );
  }
}
