import React, { useState, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { useSignIn } from '@clerk/clerk-expo';
import { useRouter, Href, Link } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mail, Lock, KeyRound, ArrowRight, ArrowLeft, ShieldCheck, Sparkles } from 'lucide-react-native';
import Colors from '@/constants/colors';
import * as Haptics from 'expo-haptics';

/**
 * Password reset flow (Apple Guideline 5.1.1 requires a reset path for
 * email/password accounts). Two steps via Clerk:
 * 1. Email → Clerk sends a 6-digit code with `reset_password_email_code`.
 * 2. Code + new password → `attemptFirstFactor` completes the reset and
 *    signs the user in.
 */
export default function ForgotPasswordScreen() {
  const { signIn, setActive, isLoaded } = useSignIn();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 50, friction: 10, useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  const triggerShake = useCallback(() => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const handleSendCode = useCallback(async () => {
    if (!isLoaded) return;
    if (!email.trim()) {
      setError('Please enter your email address');
      triggerShake();
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      await signIn.create({
        strategy: 'reset_password_email_code',
        identifier: email.trim(),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep('reset');
    } catch (err: unknown) {
      console.error('Password reset request error:', JSON.stringify(err, null, 2));
      const clerkError = err as { errors?: { message?: string; longMessage?: string }[] };
      setError(clerkError.errors?.[0]?.longMessage || clerkError.errors?.[0]?.message || 'Could not send the reset code. Please try again.');
      triggerShake();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsLoading(false);
    }
  }, [isLoaded, email, signIn, triggerShake]);

  const handleReset = useCallback(async () => {
    if (!isLoaded) return;
    if (!code.trim() || !password.trim()) {
      setError('Please enter the code and your new password');
      triggerShake();
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters');
      triggerShake();
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code: code.trim(),
        password,
      });

      if (result.status === 'complete' && result.createdSessionId) {
        await setActive({ session: result.createdSessionId });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace('/' as Href);
      } else {
        setError('Password reset could not be completed. Please try again.');
        triggerShake();
      }
    } catch (err: unknown) {
      console.error('Password reset error:', JSON.stringify(err, null, 2));
      const clerkError = err as { errors?: { message?: string; longMessage?: string }[] };
      setError(clerkError.errors?.[0]?.longMessage || clerkError.errors?.[0]?.message || 'Invalid or expired code. Please try again.');
      triggerShake();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsLoading(false);
    }
  }, [isLoaded, code, password, signIn, setActive, router, triggerShake]);

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#121212', '#1a1a2e', '#16213e', '#121212']}
        style={StyleSheet.absoluteFill}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            style={styles.backRow}
            onPress={() => router.replace('/sign-in' as Href)}
            testID="forgot-password-back"
          >
            <ArrowLeft size={20} color={Colors.dark.subtext} />
            <Text style={styles.backText}>Back to sign in</Text>
          </Pressable>

          <Animated.View
            style={[
              styles.headerSection,
              { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
          >
            <View style={styles.logoContainer}>
              <LinearGradient
                colors={['#6366F1', '#8B5CF6']}
                style={styles.logoGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                {step === 'email' ? <KeyRound size={28} color="#FFF" /> : <ShieldCheck size={28} color="#FFF" />}
              </LinearGradient>
            </View>
            <Text style={styles.title}>
              {step === 'email' ? 'Reset Password' : 'Check Your Email'}
            </Text>
            <Text style={styles.subtitle}>
              {step === 'email'
                ? 'Enter the email linked to your account and we\u2019ll send you a reset code'
                : `We sent a 6-digit code to ${email.trim()}. Enter it below with your new password.`}
            </Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.formSection,
              {
                opacity: fadeAnim,
                transform: [{ translateX: shakeAnim }, { translateY: slideAnim }],
              },
            ]}
          >
            {error ? (
              <View style={styles.errorContainer}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {step === 'email' ? (
              <View style={styles.inputContainer}>
                <View style={styles.inputIcon}>
                  <Mail size={18} color={Colors.dark.inactive} />
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Email address"
                  placeholderTextColor={Colors.dark.inactive}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  testID="forgot-password-email"
                />
              </View>
            ) : (
              <>
                <View style={styles.inputContainer}>
                  <View style={styles.inputIcon}>
                    <ShieldCheck size={18} color={Colors.dark.inactive} />
                  </View>
                  <TextInput
                    style={styles.input}
                    placeholder="6-digit code"
                    placeholderTextColor={Colors.dark.inactive}
                    value={code}
                    onChangeText={(text) => setCode(text.replace(/[^0-9]/g, ''))}
                    keyboardType="number-pad"
                    maxLength={6}
                    autoComplete="sms-otp"
                    testID="forgot-password-code"
                  />
                </View>

                <View style={styles.inputContainer}>
                  <View style={styles.inputIcon}>
                    <Lock size={18} color={Colors.dark.inactive} />
                  </View>
                  <TextInput
                    style={styles.input}
                    placeholder="New password"
                    placeholderTextColor={Colors.dark.inactive}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    testID="forgot-password-new"
                  />
                  <Pressable
                    style={styles.eyeButton}
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={12}
                  >
                    <Sparkles size={16} color={Colors.dark.inactive} />
                  </Pressable>
                </View>
              </>
            )}

            <Pressable
              style={({ pressed }) => [
                styles.actionButton,
                pressed && styles.actionButtonPressed,
                isLoading && styles.actionButtonDisabled,
              ]}
              onPress={step === 'email' ? handleSendCode : handleReset}
              disabled={isLoading}
              testID="forgot-password-submit"
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <Text style={styles.actionButtonText}>
                    {step === 'email' ? 'Send Reset Code' : 'Reset Password'}
                  </Text>
                  <ArrowRight size={18} color="#FFF" />
                </>
              )}
            </Pressable>

            {step === 'reset' && (
              <Pressable
                style={styles.resendRow}
                onPress={handleSendCode}
                disabled={isLoading}
                testID="forgot-password-resend"
              >
                <Text style={styles.resendText}>Didn&apos;t get the code? Resend</Text>
              </Pressable>
            )}
          </Animated.View>

          <Animated.View style={[styles.footerSection, { opacity: fadeAnim }]}>
            <View style={styles.signUpRow}>
              <Text style={styles.signUpText}>Remembered it? </Text>
              <Link href={'/sign-in' as Href} asChild>
                <Pressable testID="forgot-password-to-sign-in">
                  <Text style={styles.signUpLink}>Sign In</Text>
                </Pressable>
              </Link>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 24,
  },
  backText: {
    color: Colors.dark.subtext,
    fontSize: 15,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 40,
  },
  logoContainer: {
    marginBottom: 24,
  },
  logoGradient: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 32,
    fontWeight: '800' as const,
    color: '#FFF',
    letterSpacing: -0.8,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: Colors.dark.subtext,
    textAlign: 'center',
    lineHeight: 22,
  },
  formSection: {
    marginBottom: 32,
  },
  errorContainer: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
  },
  errorText: {
    color: '#F87171',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 14,
    paddingHorizontal: 16,
    height: 56,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: '#FFF',
    height: '100%',
  },
  eyeButton: {
    padding: 4,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.primary,
    borderRadius: 14,
    height: 56,
    gap: 8,
    marginTop: 8,
  },
  actionButtonPressed: {
    opacity: 0.85,
  },
  actionButtonDisabled: {
    opacity: 0.6,
  },
  actionButtonText: {
    fontSize: 17,
    fontWeight: '700' as const,
    color: '#FFF',
  },
  resendRow: {
    alignItems: 'center',
    marginTop: 16,
  },
  resendText: {
    color: Colors.dark.subtext,
    fontSize: 14,
  },
  footerSection: {
    alignItems: 'center',
  },
  signUpRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  signUpText: {
    color: Colors.dark.subtext,
    fontSize: 15,
  },
  signUpLink: {
    color: Colors.dark.primary,
    fontSize: 15,
    fontWeight: '600' as const,
  },
});
