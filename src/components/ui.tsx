import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useSegments, type Href } from 'expo-router';
import { ArrowLeft, ArrowRight, RefreshCw, WifiOff } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { useApp } from '../providers/AppProvider';
import { errorText } from '../lib/supabase';

export const go = (path: string) => router.push(path as Href);
export const replace = (path: string) => router.replace(path as Href);
export function T({
  children,
  muted,
  size = 15,
  weight = '400',
  style,
  ...rest
}: PropsWithChildren<{
  muted?: boolean;
  size?: number;
  weight?: TextStyle['fontWeight'];
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}>) {
  const { colors } = useApp();
  return (
    <Text
      {...rest}
      style={[
        {
          color: muted ? colors.muted : colors.text,
          fontSize: size,
          fontWeight: weight,
          lineHeight: size * 1.45,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function LoopMark({ size = 40 }: { size?: number }) {
  const { colors } = useApp();
  return (
    <LinearGradient
      colors={[colors.primary, colors.primaryEnd]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.35,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ rotate: '-8deg' }],
      }}
    >
      <Svg width={size * 0.8} height={size * 0.8} viewBox="0 0 48 48">
        <Path
          d="M24 24C11 4 1 20 9 29c8 9 14-4 20-12 8-10 19 3 10 13-7 8-13-3-15-6Z"
          fill="none"
          stroke={colors.onPrimary}
          strokeWidth="4"
          strokeLinecap="round"
        />
      </Svg>
    </LinearGradient>
  );
}
export function IconButton({
  children,
  onPress,
  label,
  badge,
  active,
}: PropsWithChildren<{ onPress: () => void; label: string; badge?: number; active?: boolean }>) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 44,
        minHeight: 44,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: active ? colors.soft : 'transparent',
        opacity: pressed ? 0.55 : 1,
      })}
    >
      {children}
      {!!badge && (
        <View
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            backgroundColor: colors.primary,
            borderRadius: 10,
            paddingHorizontal: 5,
            minWidth: 17,
          }}
        >
          <Text style={{ color: colors.onPrimary, fontSize: 10, textAlign: 'center' }}>
            {badge > 99 ? '99+' : badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
export function Button({
  title,
  onPress,
  loading,
  disabled,
  secondary,
  danger,
  compact,
  icon,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
  compact?: boolean;
  icon?: ReactNode;
}) {
  const { colors } = useApp();
  const foreground = secondary ? colors.text : colors.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 46,
        paddingHorizontal: compact ? 14 : 22,
        paddingVertical: 12,
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: danger ? colors.danger : secondary ? colors.soft : colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 8,
        opacity: disabled || pressed ? 0.55 : 1,
      })}
    >
      {!secondary && !danger && (
        <LinearGradient
          pointerEvents="none"
          colors={[colors.primary, colors.primaryEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <>
          {icon}
          <Text style={{ color: foreground, fontWeight: '700', fontSize: 14 }}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}
export function Field({ label, ...props }: TextInputProps & { label?: string }) {
  const { colors } = useApp();
  return (
    <View style={{ gap: 7 }}>
      {label && (
        <T weight="600" size={13}>
          {label}
        </T>
      )}
      <TextInput
        accessibilityLabel={label || props.placeholder}
        placeholderTextColor={colors.muted}
        selectionColor={colors.primary}
        {...props}
        style={[
          {
            color: colors.text,
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.line,
            borderRadius: 16,
            padding: 15,
            fontSize: 16,
            minHeight: 50,
            textAlignVertical: props.multiline ? 'top' : 'center',
          },
          props.style,
        ]}
      />
    </View>
  );
}
export function Page({
  children,
  title,
  subtitle,
  right,
  back = false,
  scroll = false,
  avoidKeyboard = false,
  style,
}: PropsWithChildren<{
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  back?: boolean;
  scroll?: boolean;
  avoidKeyboard?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  const { colors, online } = useApp();
  const segments = useSegments();
  const insideTabs = segments.some((segment) => segment === '(tabs)');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealFocusedInput = () => {
    if (!avoidKeyboard || !Keyboard.isVisible()) return;
    const input = TextInput.State.currentlyFocusedInput();
    if (input) scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
  };
  useEffect(() => {
    if (!avoidKeyboard) return;
    const listener = Keyboard.addListener('keyboardDidShow', () => {
      const input = TextInput.State.currentlyFocusedInput();
      if (input) scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
    });
    return () => listener.remove();
  }, [avoidKeyboard]);
  return (
    <KeyboardAvoidingView enabled={avoidKeyboard} behavior="padding" style={{ flex: 1 }}>
      <SafeAreaView
        edges={insideTabs ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
        style={{ flex: 1, backgroundColor: colors.bg }}
      >
        {!online && (
          <View
            style={{
              padding: 9,
              backgroundColor: colors.soft,
              flexDirection: 'row',
              gap: 8,
              justifyContent: 'center',
            }}
          >
            <WifiOff size={15} color={colors.muted} />
            <T size={12}>You're offline. Messages will wait in your outbox.</T>
          </View>
        )}
        {title && (
          <View
            style={{
              paddingHorizontal: 22,
              paddingTop: 12,
              paddingBottom: 18,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
            }}
          >
            {back && (
              <IconButton
                label="Back"
                onPress={() => (router.canGoBack() ? router.back() : replace('/'))}
              >
                <ArrowLeft size={23} color={colors.text} />
              </IconButton>
            )}
            <View style={{ flex: 1 }}>
              <T size={28} weight="800" style={{ letterSpacing: -1 }}>
                {title}
              </T>
              {subtitle && (
                <T muted size={12}>
                  {subtitle}
                </T>
              )}
            </View>
            {right}
          </View>
        )}
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            onLayout={revealFocusedInput}
            onFocus={revealFocusedInput}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              { padding: 22, paddingTop: 4, gap: 18, paddingBottom: 40 },
              style,
            ]}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, style]}>{children}</View>
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}
export function Empty({
  title,
  message,
  action,
  onAction,
}: {
  title: string;
  message: string;
  action?: string;
  onAction?: () => void;
}) {
  const { colors } = useApp();
  return (
    <View
      style={{
        padding: 34,
        gap: 14,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 240,
      }}
    >
      <View style={{ backgroundColor: colors.soft, padding: 20, borderRadius: 30 }}>
        <LoopMark size={40} />
      </View>
      <T size={21} weight="700" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T muted style={{ textAlign: 'center', maxWidth: 290 }}>
        {message}
      </T>
      {action && onAction && (
        <Button
          title={action}
          onPress={onAction}
          icon={<ArrowRight size={16} color={colors.onPrimary} />}
        />
      )}
    </View>
  );
}
export function Loading() {
  const { colors } = useApp();
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator color={colors.primary} size="large" />
      <T muted style={{ marginTop: 12 }}>
        Getting your loop ready…
      </T>
    </View>
  );
}
export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const { colors } = useApp();
  return (
    <View
      accessibilityRole="alert"
      style={{
        margin: 16,
        padding: 18,
        gap: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.danger,
      }}
    >
      <T>{errorText(error)}</T>
      {retry && (
        <Button
          title="Try again"
          secondary
          onPress={retry}
          icon={<RefreshCw size={16} color={colors.text} />}
        />
      )}
    </View>
  );
}
export function useTask() {
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<unknown>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
      done?.();
    } catch (error) {
      Alert.alert('Couldn’t finish', errorText(error));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
export function useToast() {
  const { colors } = useApp();
  const [notice, setNotice] = useState<{ text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  return {
    show: (text: string) => setNotice({ text }),
    toast: notice ? (
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{ backgroundColor: colors.primary, borderRadius: 16, padding: 14 }}
      >
        <T style={{ color: colors.onPrimary }}>{notice.text}</T>
      </View>
    ) : null,
  };
}
export function confirm(title: string, message: string, action: () => void) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Confirm', style: 'destructive', onPress: action },
  ]);
}
