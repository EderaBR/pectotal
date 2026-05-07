import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/auth/auth_provider.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final userAsync = ref.watch(currentUserProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Edera Campo'),
        actions: [
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Sair',
            onPressed: () async {
              await ref.read(authStateProvider.notifier).logout();
            },
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              userAsync.when(
                data: (user) => user != null
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Olá, ${(user['nome'] as String).split(' ').first}!',
                            style: const TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF1A3009),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            _perfilLabel(user['perfil'] as String),
                            style: const TextStyle(
                              fontSize: 13,
                              color: Color(0xFF6B7280),
                            ),
                          ),
                        ],
                      )
                    : const SizedBox.shrink(),
                loading: () => const SizedBox.shrink(),
                error: (_, __) => const SizedBox.shrink(),
              ),
              const SizedBox(height: 28),

              const Text(
                'Acesso rápido',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF6B7280),
                  letterSpacing: 0.5,
                ),
              ),
              const SizedBox(height: 12),

              Expanded(
                child: GridView.count(
                  crossAxisCount: 2,
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  childAspectRatio: 1.15,
                  children: [
                    _QuickTile(
                      icon: Icons.add_circle_outline,
                      label: 'Registrar Manejo',
                      color: const Color(0xFF2D5016),
                      onTap: () => context.go('/manejo/novo'),
                    ),
                    _QuickTile(
                      icon: Icons.assignment_outlined,
                      label: 'Ver Manejos',
                      color: const Color(0xFF4A7C59),
                      onTap: () => context.go('/manejo'),
                    ),
                    _QuickTile(
                      icon: Icons.groups_outlined,
                      label: 'Lotes',
                      color: const Color(0xFF6A4E23),
                      onTap: () => context.go('/lotes'),
                    ),
                    _QuickTile(
                      icon: Icons.pets_outlined,
                      label: 'Animais',
                      color: const Color(0xFF8B4513),
                      onTap: () => context.go('/animais'),
                    ),
                    _QuickTile(
                      icon: Icons.inventory_2_outlined,
                      label: 'Estoque',
                      color: const Color(0xFF1565C0),
                      onTap: () => context.go('/estoque'),
                    ),
                    _QuickTile(
                      icon: Icons.blender_outlined,
                      label: 'Fábrica',
                      color: const Color(0xFF7B1FA2),
                      onTap: () => context.go('/fabrica'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _perfilLabel(String perfil) {
    const labels = {
      'proprietario': 'Proprietário',
      'gestor': 'Gestor',
      'tecnico': 'Técnico',
      'operacional': 'Operacional',
    };
    return labels[perfil] ?? perfil;
  }
}

class _QuickTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickTile({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          boxShadow: [
            BoxShadow(
              color: color.withOpacity(0.08),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
          border: Border.all(color: color.withOpacity(0.15)),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: color.withOpacity(0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, color: color, size: 24),
            ),
            const SizedBox(height: 10),
            Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
