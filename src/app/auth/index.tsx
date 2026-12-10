import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { brand } from '../../config/brand';
import { useApp } from '../../providers/AppProvider';
import { configured } from '../../lib/supabase';
import {
  firebaseSignUp,
  firebaseSignIn,
  firebaseResend,
  firebaseReset,
  checkPendingVerification,
} from '../../lib/firebaseAuth';
import { openGmail } from '../../lib/openMail';
import { Button, Field, LoopMark, Page, T, replace, useTask } from '../../components/ui';

export default function AuthScreen() {
  const { session, colors } = useApp();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendWait, setResendWait] = useState(0);
  const { busy, run } = useTask();
  const checking = useRef(false);
  const checkVerification = useCallback(async (manual = false) => {
    if (checking.current) return;
    checking.current = true;
    try {
      const pending = await checkPendingVerification();
      if (!pending) return;
      setEmail(pending.email);
      setNeedsVerification(!pending.verified);
      if (pending.verified) {
        setMode('login');
        setNotice(
          'Email verified successfully! Your account is ready. Sign in to step into your loop.',
        );
      } else if (manual)
        setNotice(
          'Your email is not verified yet. Open Gmail and tap the verification link. Check spam too.',
        );
    } catch (error) {
      if (manual) throw error;
    } finally {
      checking.current = false;
    }
  }, []);
  useEffect(() => {
    // The check awaits secure storage and Firebase before updating state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void checkVerification();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkVerification();
    });
    return () => listener.remove();
  }, [checkVerification]);
  useEffect(() => {
    if (resendWait <= 0) return;
    const timer = setTimeout(() => setResendWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendWait]);
  const verificationNotice =
    'Open the verification email from Firebase, confirm your email in the browser, then return here and sign in. Check spam if it is missing.';
  useEffect(() => {
    if (session)
      void AsyncStorage.getItem('pending-route').then((path) => {
        void AsyncStorage.removeItem('pending-route');
        replace(path?.startsWith('/') && !path.startsWith('/auth') ? path : '/');
      });
  }, [session]);
  const submit = () =>
    void run(async () => {
      setNotice('');
      if (!email.includes('@')) throw new Error('Enter your email address.');
      if (mode === 'reset') {
        await firebaseReset(email);
        setNotice(
          'If this email has an account, a password reset link will arrive. Complete it in your browser, then sign in here.',
        );
        return;
      }
      if (mode === 'signup' && password.length < 10)
        throw new Error('Use a password with at least 10 characters.');
      if (mode === 'signup') {
        await firebaseSignUp(email, password);
        setNeedsVerification(true);
        setResendWait(60);
        setNotice(verificationNotice);
      } else if (!(await firebaseSignIn(email, password))) {
        setNeedsVerification(true);
        setNotice(
          'Your email is not verified yet. Open the verification email, then sign in again. You can request another email below.',
        );
      }
    });
  const resendVerification = () =>
    void run(async () => {
      if (!email.includes('@')) throw new Error('Enter your email address first.');
      if (!password) throw new Error('Enter your password to resend verification.');
      await firebaseResend(email, password);
      setResendWait(60);
      setNotice(verificationNotice);
    });
  return (
    <Page scroll avoidKeyboard>
      <LinearGradient
        colors={[colors.primary, colors.primaryEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          marginTop: 20,
          padding: 28,
          paddingTop: 38,
          borderRadius: 32,
          minHeight: 290,
          justifyContent: 'space-between',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <LoopMark />
          <T size={24} weight="800" style={{ color: colors.onPrimary, letterSpacing: -1 }}>
            {brand.name}
          </T>
        </View>
        <View>
          <T
            size={39}
            weight="800"
            style={{ color: colors.onPrimary, letterSpacing: -1.8, lineHeight: 44 }}
          >
            A little closer.{'\n'}A little more you.
          </T>
          <T style={{ color: colors.onPrimary, marginTop: 14 }}>{brand.tagline}</T>
        </View>
      </LinearGradient>
      <View style={{ gap: 16, marginTop: 28 }}>
        <T size={26} weight="700">
          {mode === 'login'
            ? 'Good to see you.'
            : mode === 'signup'
              ? 'Find your people.'
              : 'A fresh start.'}
        </T>
        <T muted>
          {mode === 'signup'
            ? 'Create an account and start making connections.'
            : mode === 'reset'
              ? 'We’ll email you a link to reset your password.'
              : 'Sign in to see what’s happening in your loop.'}
        </T>
        {!configured && (
          <View style={{ backgroundColor: colors.soft, padding: 16, borderRadius: 18 }}>
            <T weight="700">Connect your backend</T>
            <T muted size={13}>
              Copy .env.example to .env, add your Supabase URL and publishable key, and restart
              Expo. See README.md for local setup.
            </T>
          </View>
        )}
        <Field
          label="Email address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setNeedsVerification(false);
            setNotice('');
          }}
          placeholder="you@example.com"
        />
        {mode !== 'reset' && (
          <Field
            label="Password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={submit}
            value={password}
            onChangeText={setPassword}
            placeholder={mode === 'signup' ? 'At least 10 characters' : 'Your password'}
          />
        )}
        {!!notice && <T style={{ color: colors.primary }}>{notice}</T>}
        {needsVerification && mode !== 'reset' && (
          <View style={{ gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.soft }}>
            <T weight="700">Verify your email</T>
            <T size={13}>
              We sent a verification link to {email}. Open your inbox, tap the link, then return
              here.
            </T>
            <Button
              title="Open Gmail to verify"
              onPress={() => void run(openGmail)}
              disabled={busy}
            />
            <Button
              title="I've verified my email"
              secondary
              loading={busy}
              onPress={() => void run(() => checkVerification(true))}
            />
            <Button
              secondary
              title={
                resendWait > 0
                  ? `Resend verification in ${resendWait}s`
                  : 'Resend verification email'
              }
              onPress={resendVerification}
              disabled={!configured || busy || resendWait > 0}
            />
          </View>
        )}
        <Button
          title={
            mode === 'login'
              ? 'Step into your loop'
              : mode === 'signup'
                ? 'Create account'
                : 'Send reset link'
          }
          onPress={submit}
          loading={busy}
          disabled={!configured}
        />
        <Button
          secondary
          title={
            mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'
          }
          onPress={() => {
            setMode(mode === 'login' ? 'signup' : 'login');
            setNotice('');
            setNeedsVerification(false);
          }}
        />
        {mode === 'login' && (
          <Button secondary title="Forgot your password?" onPress={() => setMode('reset')} />
        )}
      </View>
    </Page>
  );
}
