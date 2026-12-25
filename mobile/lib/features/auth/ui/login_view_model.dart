import 'package:flutter/foundation.dart';

import '../../../app/session_controller.dart';
import '../../../core/network/api_error.dart';

class LoginViewModel extends ChangeNotifier {
  LoginViewModel(this._session);

  final SessionController _session;

  bool _isSubmitting = false;
  String? _errorMessage;

  bool get isSubmitting => _isSubmitting;
  String? get errorMessage => _errorMessage;

  Future<bool> submit({required String email, required String password}) async {
    final trimmedEmail = email.trim();
    if (trimmedEmail.isEmpty || !trimmedEmail.contains('@')) {
      _errorMessage = 'Escribe un correo electrónico válido.';
      notifyListeners();
      return false;
    }
    if (password.isEmpty) {
      _errorMessage = 'Escribe tu contraseña.';
      notifyListeners();
      return false;
    }

    _isSubmitting = true;
    _errorMessage = null;
    notifyListeners();

    try {
      await _session.login(email: trimmedEmail, password: password);
      _isSubmitting = false;
      notifyListeners();
      return true;
    } on ApiException catch (error) {
      _isSubmitting = false;
      _errorMessage =
          error.isRateLimited && error.retryAfterSeconds != null
              ? '${error.message} (reintenta en ${error.retryAfterSeconds} s)'
              : error.message;
      notifyListeners();
      return false;
    } catch (_) {
      _isSubmitting = false;
      _errorMessage =
          'No pudimos iniciar sesión. Verifica tu conexión e inténtalo de nuevo.';
      notifyListeners();
      return false;
    }
  }
}
