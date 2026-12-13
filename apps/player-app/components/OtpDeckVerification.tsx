import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
  ViewProps,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import { Check, ClipboardPaste } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { Text, haptic } from '@turfhub/mobile-core';

export type OtpDeckStatus = 'idle' | 'checking' | 'success' | 'error';

export interface OtpDeckVerificationProps {
  phoneDisplay: string;
  otp: string;
  onChangeOtp: (code: string) => void;
  onComplete: (code: string) => void;
  onResend: () => void;
  onChangePhone: () => void;
  status: OtpDeckStatus;
  errorMessage?: string;
  countdown: number;
  length?: number;
  locale?: string;
}

const AnimatedView = Animated.View as unknown as React.ComponentType<
  Omit<ViewProps, 'style'> & { style?: StyleProp<any> }
>;
const AnimatedRect = Animated.createAnimatedComponent(Rect);

function computeRoundedRectPerimeter(w: number, h: number, r: number): number {
  const straightW = Math.max(0, w - 2 * r);
  const straightH = Math.max(0, h - 2 * r);
  return 2 * (straightW + straightH) + 2 * Math.PI * r;
}

export function maskPhoneNumberForDisplay(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const localTen = digits.length >= 10 ? digits.slice(-10) : digits;
  if (localTen.length < 4) {
    return rawPhone || '+91 ••••••';
  }
  const last4 = localTen.slice(-4);
  return `+91 •••••• ${last4}`;
}

interface OrbitSparkProps {
  width: number;
  height: number;
  radius: number;
  active: boolean;
  color: string;
  glowColor: string;
  strokeWidth?: number;
  solidOnSuccess?: boolean;
}

function OrbitSpark({
  width,
  height,
  radius,
  active,
  color,
  glowColor,
  strokeWidth = 2.2,
  solidOnSuccess = false,
}: OrbitSparkProps) {
  const inset = Math.ceil(strokeWidth);
  const rectW = Math.max(10, width - inset * 2);
  const rectH = Math.max(10, height - inset * 2);
  const rx = Math.max(4, radius - inset / 2);
  const perimeter = useMemo(
    () => computeRoundedRectPerimeter(rectW, rectH, rx),
    [rectW, rectH, rx],
  );
  const sparkLen = perimeter * 0.34;
  const gapLen = Math.max(1, perimeter - sparkLen);

  const offset = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (solidOnSuccess) {
      opacity.value = withTiming(1, { duration: 220 });
      offset.value = 0;
      return;
    }
    if (active) {
      opacity.value = withTiming(1, { duration: 180 });
      offset.value = 0;
      offset.value = withRepeat(
        withTiming(-perimeter, {
          duration: 1300,
          easing: Easing.linear,
        }),
        -1,
        false,
      );
    } else {
      opacity.value = withTiming(0, { duration: 180 });
    }
  }, [active, solidOnSuccess, perimeter, offset, opacity]);

  const animatedGlowProps = useAnimatedProps(() => ({
    strokeDashoffset: offset.value,
    strokeOpacity: opacity.value * 0.32,
  }));

  const animatedCoreProps = useAnimatedProps(() => ({
    strokeDashoffset: offset.value,
    strokeOpacity: opacity.value,
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        {solidOnSuccess ? (
          <Rect
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
          />
        ) : (
          <>
            <AnimatedRect
              x={inset}
              y={inset}
              width={rectW}
              height={rectH}
              rx={rx}
              ry={rx}
              fill="none"
              stroke={glowColor}
              strokeWidth={strokeWidth + 2.4}
              strokeLinecap="round"
              strokeDasharray={`${sparkLen} ${gapLen}`}
              animatedProps={animatedGlowProps}
            />
            <AnimatedRect
              x={inset}
              y={inset}
              width={rectW}
              height={rectH}
              rx={rx}
              ry={rx}
              fill="none"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={`${sparkLen} ${gapLen}`}
              animatedProps={animatedCoreProps}
            />
          </>
        )}
      </Svg>
    </View>
  );
}

interface DeckPlateProps {
  index: number;
  total: number;
  char: string;
  isFocused: boolean;
  hasError: boolean;
  isCollapsed: boolean;
  cardWidth: number;
  cardHeight: number;
  stepWidth: number;
  digitsCount: number;
  fanStrength: SharedValue<number>;
  reducedMotion: boolean;
}

function DeckPlate({
  index,
  total,
  char,
  isFocused,
  hasError,
  isCollapsed,
  cardWidth,
  cardHeight,
  stepWidth,
  digitsCount,
  fanStrength,
  reducedMotion,
}: DeckPlateProps) {
  const centerIdx = (total - 1) / 2;
  const distFromCenter = index - centerIdx;
  const spreadX = distFromCenter * stepWidth;
  const fanDeg = distFromCenter * 3.8;
  const fanArcY = distFromCenter * distFromCenter * 1.05;

  const plateCollapse = useSharedValue(isCollapsed ? 1 : 0);
  const popScale = useSharedValue(1);
  const keystrokeSpark = useSharedValue(0);
  const caretOpacity = useSharedValue(1);
  const prevCharRef = useRef(char);

  useEffect(() => {
    if (reducedMotion) {
      plateCollapse.value = isCollapsed ? 1 : 0;
      return;
    }
    if (isCollapsed) {
      plateCollapse.value = withDelay(
        index * 32,
        withTiming(1, {
          duration: 360,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        }),
      );
    } else {
      plateCollapse.value = withDelay(
        (total - 1 - index) * 26,
        withSpring(0, { damping: 17, stiffness: 220 }),
      );
    }
  }, [isCollapsed, index, total, plateCollapse, reducedMotion]);

  const perimeter = useMemo(() => {
    const inset = 2;
    return computeRoundedRectPerimeter(cardWidth - inset * 2, cardHeight - inset * 2, 11);
  }, [cardWidth, cardHeight]);

  // Blinking focus cursor when slot is active and empty
  useEffect(() => {
    if (isFocused && !char) {
      caretOpacity.value = withRepeat(
        withSequence(withTiming(1, { duration: 420 }), withTiming(0.15, { duration: 420 })),
        -1,
        true,
      );
    } else {
      caretOpacity.value = 0;
    }
  }, [isFocused, char, caretOpacity]);

  // Tactile pop + edge spark whenever a digit lands in this plate
  useEffect(() => {
    if (char && !prevCharRef.current) {
      if (!reducedMotion) {
        popScale.value = withSequence(
          withSpring(1.08, { damping: 14, stiffness: 380 }),
          withSpring(1, { damping: 16, stiffness: 280 }),
        );
        keystrokeSpark.value = 0;
        keystrokeSpark.value = withTiming(1, {
          duration: 420,
          easing: Easing.out(Easing.cubic),
        });
      }
    }
    prevCharRef.current = char;
  }, [char, popScale, keystrokeSpark, reducedMotion]);

  const plateStyle = useAnimatedStyle(() => {
    const c = plateCollapse.value;
    const f = fanStrength.value * (1 - c);

    const tx = interpolate(c, [0, 1], [spreadX, 0]);
    const ty = interpolate(c, [0, 1], [fanArcY * f, index * 0.45]);
    const rotate = reducedMotion ? 0 : fanDeg * f;
    const scale = popScale.value * interpolate(c, [0, 1], [1, index === total - 1 ? 1.12 : 0.94]);

    // Fade non-front cards out at the end of stack collapse so the front stacked card takes over cleanly
    const opacity =
      index === total - 1 ? interpolate(c, [0.75, 1], [1, 0]) : interpolate(c, [0.45, 0.9], [1, 0]);

    return {
      opacity,
      zIndex: char ? 10 + index : index + 1,
      transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rotate}deg` }, { scale }],
    };
  });

  const caretStyle = useAnimatedStyle(() => ({
    opacity: caretOpacity.value,
  }));

  const sparkDashLen = perimeter * 0.36;
  const keystrokeSparkProps = useAnimatedProps(() => {
    const strokeOpacity =
      keystrokeSpark.value > 0 && keystrokeSpark.value < 0.98
        ? interpolate(keystrokeSpark.value, [0, 0.25, 1], [0.95, 0.85, 0])
        : 0;
    return {
      strokeDashoffset: -perimeter * keystrokeSpark.value,
      strokeOpacity,
    };
  });

  const borderColor = hasError
    ? '#F87171'
    : isFocused
      ? '#78A9FF'
      : char
        ? 'rgba(148, 163, 184, 0.42)'
        : 'rgba(148, 163, 184, 0.18)';

  const bgColor = isFocused ? '#1F283B' : char ? '#1B2334' : '#161C29';

  return (
    <AnimatedView
      style={[
        styles.plateBase,
        {
          width: cardWidth,
          height: cardHeight,
          marginLeft: -cardWidth / 2,
          marginTop: -cardHeight / 2,
          backgroundColor: bgColor,
          borderColor,
          shadowOpacity: digitsCount > 0 ? 0.32 : 0.18,
        },
        plateStyle,
      ]}
    >
      {/* Top specular highlight */}
      <View style={styles.plateSheen} />

      {/* Edge-runner SVG spark on each keystroke */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width={cardWidth} height={cardHeight}>
          <AnimatedRect
            x={1.5}
            y={1.5}
            width={cardWidth - 3}
            height={cardHeight - 3}
            rx={11}
            ry={11}
            fill="none"
            stroke="#78A9FF"
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray={`${sparkDashLen} ${Math.max(1, perimeter - sparkDashLen)}`}
            animatedProps={keystrokeSparkProps}
          />
        </Svg>
      </View>

      {char ? (
        <Text variant="title1" style={styles.plateDigit}>
          {char}
        </Text>
      ) : isFocused ? (
        <AnimatedView style={[styles.caret, caretStyle]} />
      ) : null}
    </AnimatedView>
  );
}

export function OtpDeckVerification({
  phoneDisplay,
  otp,
  onChangeOtp,
  onComplete,
  onResend,
  onChangePhone,
  status,
  errorMessage,
  countdown,
  length = 6,
  locale = 'en',
}: OtpDeckVerificationProps) {
  const { width: windowWidth } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const inputRef = useRef<{ focus: () => void } | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(true);
  const lastCompletedCodeRef = useRef<string>('');

  const availableWidth = Math.min(windowWidth - 48, 432);
  const stageWidth = Math.max(270, availableWidth - 40);
  const stepWidth = Math.min(54, Math.floor((stageWidth - 6) / length));
  const cardWidth = Math.max(38, stepWidth - 7);
  const cardHeight = Math.round(cardWidth * 1.32);

  const stackW = Math.round(cardWidth * 1.18);
  const stackH = Math.round(cardHeight * 1.16);

  const collapseProgress = useSharedValue(0);
  const fanStrength = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const stackScale = useSharedValue(0.92);
  const checkScale = useSharedValue(0);

  const isCheckingOrSuccess = status === 'checking' || status === 'success';

  // Auto-focus hidden OTP input on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 180);
    return () => clearTimeout(timer);
  }, []);

  // Fan cards gracefully as digits fill
  useEffect(() => {
    const targetFan = otp.length === 0 ? 0 : Math.min(1, 0.35 + (otp.length / length) * 0.65);
    fanStrength.value = reducedMotion
      ? targetFan
      : withSpring(targetFan, { damping: 16, stiffness: 210 });
  }, [otp.length, length, fanStrength, reducedMotion]);

  // Collapse plates into stacked center card when verifying, unstack cleanly on error/idle
  useEffect(() => {
    if (isCheckingOrSuccess) {
      for (let i = 0; i < length; i++) {
        // Stagger handled smoothly via shared collapseProgress + per-plate spring feel
      }
      collapseProgress.value = reducedMotion
        ? 1
        : withTiming(1, {
            duration: 380,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
          });
      stackScale.value = reducedMotion
        ? 1
        : withDelay(180, withSpring(1, { damping: 15, stiffness: 240 }));
    } else {
      collapseProgress.value = reducedMotion ? 0 : withSpring(0, { damping: 18, stiffness: 220 });
      stackScale.value = withTiming(0.92, { duration: 180 });
      checkScale.value = 0;
    }
  }, [isCheckingOrSuccess, collapseProgress, stackScale, checkScale, length, reducedMotion]);

  // Trigger check badge pop on success
  useEffect(() => {
    if (status === 'success') {
      checkScale.value = reducedMotion ? 1 : withSpring(1, { damping: 12, stiffness: 280 });
    }
  }, [status, checkScale, reducedMotion]);

  // Trigger damped horizontal shake on error verdict
  useEffect(() => {
    if (status === 'error' && !reducedMotion) {
      shakeX.value = withSequence(
        withTiming(-11, { duration: 55 }),
        withTiming(11, { duration: 55 }),
        withTiming(-8, { duration: 50 }),
        withTiming(8, { duration: 50 }),
        withTiming(-4, { duration: 45 }),
        withTiming(0, { duration: 45 }),
      );
      lastCompletedCodeRef.current = '';
    }
  }, [status, shakeX, reducedMotion]);

  const deckShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const stackedHeroStyle = useAnimatedStyle(() => {
    const c = collapseProgress.value;
    return {
      opacity: interpolate(c, [0.55, 0.95], [0, 1]),
      transform: [{ scale: stackScale.value }],
    };
  });

  const checkBadgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
    opacity: checkScale.value,
  }));

  const handleTextChange = (raw: string) => {
    if (status === 'checking' || status === 'success') return;
    const clean = raw.replace(/\D/g, '').slice(0, length);
    if (clean.length > otp.length) {
      haptic.light();
    }
    onChangeOtp(clean);

    if (clean.length === length && clean !== lastCompletedCodeRef.current) {
      lastCompletedCodeRef.current = clean;
      haptic.success();
      onComplete(clean);
    } else if (clean.length < length) {
      lastCompletedCodeRef.current = '';
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      const digits = (clip || '').replace(/\D/g, '').slice(0, length);
      if (digits.length > 0) {
        haptic.selection();
        onChangeOtp(digits);
        if (digits.length === length) {
          lastCompletedCodeRef.current = digits;
          haptic.success();
          onComplete(digits);
        }
      }
    } catch {
      // Ignore clipboard read denial
    }
  };

  const focusDeckInput = () => {
    if (status === 'checking' || status === 'success') return;
    inputRef.current?.focus();
  };

  const isHi = locale === 'hi';
  const maskedPhone = maskPhoneNumberForDisplay(phoneDisplay);

  const heading =
    status === 'checking'
      ? isHi
        ? 'कोड की जांच हो रही है'
        : 'Checking your code'
      : status === 'success'
        ? isHi
          ? 'सत्यापन सफल!'
          : 'Code verified'
        : isHi
          ? 'अपना कोड दर्ज करें'
          : 'Enter your code';

  const subtitle =
    status === 'checking'
      ? isHi
        ? 'एक क्षण — हम इसकी पुष्टि कर रहे हैं।'
        : "One moment — we're confirming it."
      : status === 'success'
        ? isHi
          ? 'आपको साइन इन किया जा रहा है...'
          : 'Signing you in to Turf Host...'
        : status === 'error' && errorMessage
          ? errorMessage
          : null;

  const sparkColor = status === 'success' ? '#22C55E' : status === 'error' ? '#EF4444' : '#34D399';
  const sparkGlow = status === 'success' ? '#4ADE80' : status === 'error' ? '#F87171' : '#10B981';

  return (
    <View style={styles.outerWrap}>
      <View style={styles.deckCard}>
        {/* Top subtle bevel highlight matching deck container aesthetic */}
        <View style={styles.cardTopBevel} />

        {/* Header Copy */}
        <View style={styles.headerBlock}>
          <Text variant="title2" style={styles.cardTitle}>
            {heading}
          </Text>
          {subtitle ? (
            <Text
              variant="subheadline"
              style={[
                styles.cardSubtitle,
                status === 'error' ? { color: '#FCA5A5', fontWeight: '600' } : undefined,
              ]}
              align="center"
            >
              {subtitle}
            </Text>
          ) : (
            <Text variant="subheadline" style={styles.cardSubtitle} align="center">
              {isHi
                ? `${maskedPhone} पर भेजा गया ${length}-अंकीय कोड दर्ज करें`
                : `We texted a ${length}-digit code to `}
              {!isHi && <Text style={styles.phoneHighlight}>{maskedPhone}</Text>}
            </Text>
          )}
        </View>

        {/* Interactive OTP Card Deck Stage */}
        <Pressable
          onPress={focusDeckInput}
          accessibilityLabel="OTP verification code input"
          accessibilityRole="button"
          style={[styles.stageArea, { height: Math.max(106, stackH + 30) }]}
        >
          {/* Hidden system-autofill TextInput */}
          <TextInput
            ref={ref => {
              inputRef.current = ref;
            }}
            value={otp}
            onChangeText={handleTextChange}
            onFocus={() => setIsInputFocused(true)}
            onBlur={() => setIsInputFocused(false)}
            keyboardType="number-pad"
            textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : 'none'}
            autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
            maxLength={length}
            editable={status !== 'checking' && status !== 'success'}
            caretHidden
            style={styles.hiddenInput}
          />

          <AnimatedView style={[styles.deckAnchor, deckShakeStyle]}>
            {/* Individual fanned / keystroke-sparking digit plates */}
            {Array.from({ length }).map((_, i) => (
              <DeckPlate
                key={i}
                index={i}
                total={length}
                char={otp[i] || ''}
                isFocused={
                  isInputFocused &&
                  status !== 'checking' &&
                  status !== 'success' &&
                  (otp.length === i || (otp.length === length && i === length - 1))
                }
                hasError={status === 'error'}
                isCollapsed={isCheckingOrSuccess}
                cardWidth={cardWidth}
                cardHeight={cardHeight}
                stepWidth={stepWidth}
                digitsCount={otp.length}
                fanStrength={fanStrength}
                reducedMotion={Boolean(reducedMotion)}
              />
            ))}

            {/* Center stacked 3D deck + orbiting spark while checking / verified */}
            <AnimatedView
              pointerEvents="none"
              style={[
                styles.stackedWrapper,
                {
                  width: stackW,
                  height: stackH,
                  marginLeft: -stackW / 2,
                  marginTop: -stackH / 2,
                },
                stackedHeroStyle,
              ]}
            >
              {/* Layered card depth backs */}
              <View
                style={[
                  styles.stackDepthLayer,
                  { width: stackW - 4, height: stackH, top: 6, backgroundColor: '#121826' },
                ]}
              />
              <View
                style={[
                  styles.stackDepthLayer,
                  { width: stackW - 2, height: stackH, top: 3, backgroundColor: '#171E2F' },
                ]}
              />

              {/* Front center card with orbiting spark */}
              <View style={[styles.stackFrontCard, { width: stackW, height: stackH }]}>
                <View style={styles.plateSheen} />
                <OrbitSpark
                  width={stackW}
                  height={stackH}
                  radius={14}
                  active={status === 'checking'}
                  solidOnSuccess={status === 'success'}
                  color={sparkColor}
                  glowColor={sparkGlow}
                  strokeWidth={2.4}
                />
                {status === 'success' ? (
                  <AnimatedView style={[styles.checkCircle, checkBadgeStyle]}>
                    <Check size={24} color="#052E16" strokeWidth={3} />
                  </AnimatedView>
                ) : (
                  <View style={styles.checkingGlyph} />
                )}
              </View>
            </AnimatedView>
          </AnimatedView>
        </Pressable>

        {/* Quick Paste helper while entering code */}
        {status !== 'checking' && status !== 'success' && otp.length < length && (
          <TouchableOpacity
            onPress={handlePasteFromClipboard}
            style={styles.pastePill}
            activeOpacity={0.75}
          >
            <ClipboardPaste size={13} color="#94A3B8" />
            <Text variant="caption" style={styles.pastePillText}>
              {isHi ? 'क्लिपबोर्ड से पेस्ट करें' : 'Paste code'}
            </Text>
          </TouchableOpacity>
        )}

        {/* Footer inside card: Didn't get a code? Resend */}
        <View style={styles.cardFooterRow}>
          <Text variant="caption" style={styles.footerMuted}>
            {isHi ? 'कोड नहीं मिला? ' : "Didn't get a code?  "}
          </Text>
          {countdown > 0 ? (
            <Text variant="caption" style={styles.footerCountdown}>
              {isHi ? `${countdown}s में पुनः भेजें` : `Resend in ${countdown}s`}
            </Text>
          ) : (
            <TouchableOpacity
              onPress={onResend}
              disabled={status === 'checking' || status === 'success'}
              hitSlop={8}
            >
              <Text variant="caption" style={styles.resendLink}>
                {isHi ? 'पुनः भेजें' : 'Resend'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* External primary confirm fallback button (useful after editing/refocusing) */}
      {otp.length === length && status !== 'checking' && status !== 'success' && (
        <TouchableOpacity
          onPress={() => {
            lastCompletedCodeRef.current = otp;
            onComplete(otp);
          }}
          activeOpacity={0.85}
          style={styles.verifyCta}
        >
          <Text variant="bodyBold" style={styles.verifyCtaText}>
            {isHi ? 'OTP सत्यापित करें' : 'Verify & Continue'}
          </Text>
        </TouchableOpacity>
      )}

      {/* Change phone number link */}
      <TouchableOpacity
        onPress={() => {
          haptic.light();
          onChangePhone();
        }}
        disabled={status === 'checking' || status === 'success'}
        style={styles.changePhoneLink}
      >
        <Text variant="subheadline" style={styles.changePhoneText}>
          {isHi ? 'मोबाइल नंबर बदलें' : 'Change mobile number'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    width: '100%',
    alignItems: 'center',
  },
  deckCard: {
    width: '100%',
    backgroundColor: '#111622',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#232C3F',
    paddingTop: 28,
    paddingBottom: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 10,
  },
  cardTopBevel: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: 14,
    paddingHorizontal: 6,
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 8,
    textAlign: 'center',
  },
  cardSubtitle: {
    color: '#94A3B8',
    fontSize: 13.5,
    lineHeight: 19,
  },
  phoneHighlight: {
    color: '#E2E8F0',
    fontWeight: '700',
    fontSize: 13.5,
  },
  stageArea: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  hiddenInput: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0.01,
  },
  deckAnchor: {
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateBase: {
    position: 'absolute',
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 10,
    elevation: 4,
    overflow: 'hidden',
  },
  plateSheen: {
    position: 'absolute',
    top: 0,
    left: 4,
    right: 4,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  plateDigit: {
    color: '#F8FAFC',
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 28,
  },
  caret: {
    width: 2,
    height: 22,
    borderRadius: 1,
    backgroundColor: '#78A9FF',
  },
  stackedWrapper: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackDepthLayer: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#253047',
  },
  stackFrontCard: {
    borderRadius: 14,
    backgroundColor: '#192133',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
  checkingGlyph: {
    width: 18,
    height: 24,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  checkCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(148, 163, 184, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
    marginTop: 4,
    marginBottom: 8,
  },
  pastePillText: {
    color: '#CBD5E1',
    fontWeight: '600',
    fontSize: 12,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  footerMuted: {
    color: '#64748B',
    fontSize: 13,
  },
  footerCountdown: {
    color: '#94A3B8',
    fontWeight: '600',
    fontSize: 13,
  },
  resendLink: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 13,
  },
  verifyCta: {
    width: '100%',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  verifyCtaText: {
    color: '#052E16',
    fontWeight: '800',
    fontSize: 15,
  },
  changePhoneLink: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  changePhoneText: {
    color: '#64748B',
    fontWeight: '600',
  },
});
