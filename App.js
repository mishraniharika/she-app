import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet, Text, View, TouchableOpacity, ScrollView,
  TextInput, KeyboardAvoidingView, Platform, ActivityIndicator
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useState, useRef, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

// Firebase
import { initializeApp, getApps } from 'firebase/app';
import {
  initializeAuth,
  getReactNativePersistence,
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyBIU4BxAF5YXFXD_3WBmFMLRpOOIGVFKxk",
  authDomain: "she-app-cc834.firebaseapp.com",
  projectId: "she-app-cc834",
  storageBucket: "she-app-cc834.firebasestorage.app",
  messagingSenderId: "463475091104",
  appId: "1:463475091104:web:18be113ce7ca159f134bc5"
};

// ── Safe Firebase init (prevents already-initialized error on hot reload) ──
const firebaseApp = getApps().length === 0
  ? initializeApp(firebaseConfig)
  : getApps()[0];

let auth;
try {
  auth = initializeAuth(firebaseApp, {
    persistence: getReactNativePersistence(AsyncStorage)
  });
} catch (e) {
  auth = getAuth(firebaseApp);
}

// ─── APP CONSTANTS ─────────────────────────────────────────────────────────────
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const TODAY_DATE   = new Date().toISOString().split('T')[0];

// ── User-scoped key helpers — all data tied to the logged-in user's UID ──
const keys = (uid) => ({
  todayLog:     `log_${uid}_${TODAY_DATE}`,
  cycleStart:   `cycle_${uid}`,
  journalToday: `journal_${uid}_${TODAY_DATE}`,
  logPrefix:    `log_${uid}_`,
  journalPrefix:`journal_${uid}_`,
});

const MOODS = [
  { label: 'Great',   icon: 'smile'        },
  { label: 'Okay',    icon: 'meh'          },
  { label: 'Low',     icon: 'frown'        },
  { label: 'Anxious', icon: 'alert-circle' },
  { label: 'Tired',   icon: 'minus-circle' },
];

const SYMPTOMS = [
  { label: 'Cramps',      icon: 'alert-circle' },
  { label: 'Bloating',    icon: 'maximize-2'   },
  { label: 'Brain fog',   icon: 'cloud'        },
  { label: 'Fatigue',     icon: 'battery'      },
  { label: 'Mood swings', icon: 'activity'     },
  { label: 'Cravings',    icon: 'coffee'       },
  { label: 'Spotting',    icon: 'droplet'      },
  { label: 'Nausea',      icon: 'thermometer'  },
];

const NAV_ITEMS = [
  { icon: 'home',           label: 'Home'     },
  { icon: 'bar-chart-2',    label: 'Insights' },
  { icon: 'message-circle', label: 'AI Chat'  },
  { icon: 'book',           label: 'Journal'  },
  { icon: 'user',           label: 'Profile'  },
];

const SUGGESTED_QUESTIONS = [
  "Why do I get cramps?",
  "What helps with bloating?",
  "How does PCOS affect mood?",
  "Best foods for PCOS?",
  "Why am I always tired?",
];

const moodColor = {
  Great:   '#7ec8a0',
  Okay:    '#f0c97a',
  Low:     '#a0a8c8',
  Anxious: '#e8a0a8',
  Tired:   '#c4a4aa',
};

// ─── CYCLE ENGINE ──────────────────────────────────────────────────────────────
function getCyclePhase(startDateStr) {
  const start = new Date(startDateStr);
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  const dayOfCycle = Math.floor((today - start) / (1000 * 60 * 60 * 24)) + 1;
  if (dayOfCycle <= 5)  return { phase: 'Menstrual',  day: dayOfCycle, color: '#c4a4aa', pillBg: '#f5eef0' };
  if (dayOfCycle <= 13) return { phase: 'Follicular', day: dayOfCycle, color: '#e0a84a', pillBg: '#fdf3e3' };
  if (dayOfCycle <= 16) return { phase: 'Ovulation',  day: dayOfCycle, color: '#5aaa7e', pillBg: '#eaf7f1' };
  if (dayOfCycle <= 28) return { phase: 'Luteal',     day: dayOfCycle, color: '#7a8ec4', pillBg: '#edf0fa' };
  return { phase: 'Luteal', day: dayOfCycle, color: '#7a8ec4', pillBg: '#edf0fa' };
}

// ─── AUTH SCREEN ───────────────────────────────────────────────────────────────
function AuthScreen() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const clearFields = () => {
    setEmail(''); setPassword(''); setConfirmPassword('');
    setError(''); setSuccessMsg('');
  };
  const switchMode = (newMode) => { clearFields(); setMode(newMode); };

  const getFirebaseError = (code) => {
    switch (code) {
      case 'auth/email-already-in-use':   return 'This email is already registered. Try logging in.';
      case 'auth/invalid-email':          return 'Please enter a valid email address.';
      case 'auth/weak-password':          return 'Password must be at least 6 characters.';
      case 'auth/user-not-found':         return 'No account found with this email.';
      case 'auth/wrong-password':         return 'Incorrect password. Please try again.';
      case 'auth/invalid-credential':     return 'Incorrect email or password.';
      case 'auth/too-many-requests':      return 'Too many attempts. Please try again later.';
      case 'auth/network-request-failed': return 'Network error. Check your connection.';
      default:                            return 'Something went wrong. Please try again.';
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) { setError('Please fill in all fields.'); return; }
    setLoading(true); setError('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) { setError(getFirebaseError(e.code)); }
    finally { setLoading(false); }
  };

  const handleRegister = async () => {
    if (!email.trim() || !password.trim() || !confirmPassword.trim()) { setError('Please fill in all fields.'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    setLoading(true); setError('');
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) { setError(getFirebaseError(e.code)); }
    finally { setLoading(false); }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) { setError('Please enter your email address.'); return; }
    setLoading(true); setError(''); setSuccessMsg('');
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSuccessMsg('Reset email sent! Check your inbox.');
    } catch (e) { setError(getFirebaseError(e.code)); }
    finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView style={styles.authContainer} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.authScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.authHeader}>
          <Text style={styles.authAppName}>she</Text>
          <Text style={styles.authTagline}>your cycle companion</Text>
        </View>
        <View style={styles.authCard}>
          <Text style={styles.authTitle}>
            {mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create account' : 'Reset password'}
          </Text>
          <Text style={styles.authSubtitle}>
            {mode === 'login'    ? 'Sign in to continue your journey'       :
             mode === 'register' ? 'Join SHE to start tracking your health' :
                                   "We'll send a reset link to your email"}
          </Text>

          <View style={styles.authInputGroup}>
            <Text style={styles.authInputLabel}>EMAIL</Text>
            <View style={styles.authInputWrapper}>
              <Feather name="mail" size={16} color="#c4a4aa" style={styles.authInputIcon} />
              <TextInput
                style={styles.authInput} placeholder="you@example.com" placeholderTextColor="#c4a4aa"
                value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
              />
            </View>
          </View>

          {mode !== 'forgot' && (
            <View style={styles.authInputGroup}>
              <Text style={styles.authInputLabel}>PASSWORD</Text>
              <View style={styles.authInputWrapper}>
                <Feather name="lock" size={16} color="#c4a4aa" style={styles.authInputIcon} />
                <TextInput
                  style={[styles.authInput, { flex: 1 }]} placeholder="••••••••" placeholderTextColor="#c4a4aa"
                  value={password} onChangeText={setPassword} secureTextEntry={!showPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ padding: 4 }}>
                  <Feather name={showPassword ? 'eye-off' : 'eye'} size={16} color="#c4a4aa" />
                </TouchableOpacity>
              </View>
            </View>
          )}

          {mode === 'register' && (
            <View style={styles.authInputGroup}>
              <Text style={styles.authInputLabel}>CONFIRM PASSWORD</Text>
              <View style={styles.authInputWrapper}>
                <Feather name="lock" size={16} color="#c4a4aa" style={styles.authInputIcon} />
                <TextInput
                  style={[styles.authInput, { flex: 1 }]} placeholder="••••••••" placeholderTextColor="#c4a4aa"
                  value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={!showPassword}
                />
              </View>
            </View>
          )}

          {mode === 'login' && (
            <TouchableOpacity onPress={() => switchMode('forgot')} style={styles.forgotLink}>
              <Text style={styles.forgotLinkText}>Forgot password?</Text>
            </TouchableOpacity>
          )}

          {error ? (
            <View style={styles.authErrorBox}>
              <Feather name="alert-circle" size={13} color="#b5657a" />
              <Text style={styles.authErrorText}>  {error}</Text>
            </View>
          ) : null}

          {successMsg ? (
            <View style={styles.authSuccessBox}>
              <Feather name="check-circle" size={13} color="#7a9e7e" />
              <Text style={styles.authSuccessText}>  {successMsg}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.authButton, loading && { opacity: 0.7 }]}
            onPress={mode === 'login' ? handleLogin : mode === 'register' ? handleRegister : handleForgotPassword}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.authButtonText}>
                  {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Link'}
                </Text>
            }
          </TouchableOpacity>

          <View style={styles.authDivider}>
            <View style={styles.authDividerLine} />
            <Text style={styles.authDividerText}>or</Text>
            <View style={styles.authDividerLine} />
          </View>

          {mode === 'login' && (
            <TouchableOpacity onPress={() => switchMode('register')} style={styles.authSwitchBtn}>
              <Text style={styles.authSwitchText}>Don't have an account? <Text style={styles.authSwitchLink}>Sign up</Text></Text>
            </TouchableOpacity>
          )}
          {mode === 'register' && (
            <TouchableOpacity onPress={() => switchMode('login')} style={styles.authSwitchBtn}>
              <Text style={styles.authSwitchText}>Already have an account? <Text style={styles.authSwitchLink}>Sign in</Text></Text>
            </TouchableOpacity>
          )}
          {mode === 'forgot' && (
            <TouchableOpacity onPress={() => switchMode('login')} style={styles.authSwitchBtn}>
              <Text style={styles.authSwitchText}>Remember it? <Text style={styles.authSwitchLink}>Back to sign in</Text></Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.authFooter}>Your health data is private and secure 🌸</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── HOME SCREEN ───────────────────────────────────────────────────────────────
function HomeScreen({ cyclePhase, uid }) {
  const K = keys(uid);
  const [selectedMood, setSelectedMood] = useState(null);
  const [selectedSymptoms, setSelectedSymptoms] = useState([]);
  const [selectedEnergy, setSelectedEnergy] = useState(null);
  const [selectedSleep, setSelectedSleep] = useState(null);
  const [saved, setSaved] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState(null);

  useEffect(() => {
    const loadTodayLog = async () => {
      try {
        const raw = await AsyncStorage.getItem(K.todayLog);
        if (raw) {
          const log = JSON.parse(raw);
          setSelectedMood(log.mood || null);
          setSelectedSymptoms(log.symptoms || []);
          setSelectedEnergy(log.energy || null);
          setSelectedSleep(log.sleep || null);
          setLastSavedTime(log.savedAt || null);
        }
      } catch (e) { console.log('Error loading log:', e); }
    };
    loadTodayLog();
  }, [uid]);

  const toggleSymptom = (label) => {
    setSelectedSymptoms(prev =>
      prev.includes(label) ? prev.filter(s => s !== label) : [...prev, label]
    );
  };

  const handleSave = async () => {
    if (!selectedMood) { alert('Please select your mood before saving.'); return; }
    try {
      const log = {
        mood: selectedMood, symptoms: selectedSymptoms,
        energy: selectedEnergy, sleep: selectedSleep,
        savedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        date: TODAY_DATE,
      };
      await AsyncStorage.setItem(K.todayLog, JSON.stringify(log));
      setLastSavedTime(log.savedAt);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) { alert('Could not save. Please try again.'); }
  };

  const phaseDisplay = cyclePhase ? `${cyclePhase.phase} · Day ${cyclePhase.day}` : 'Set up cycle in Profile →';
  const pillBg     = cyclePhase?.pillBg || '#fde8ed';
  const phaseColor = cyclePhase?.color  || '#b5657a';

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
      <View style={styles.phaseBanner}>
        <View style={styles.phaseLeft}>
          <Feather name="refresh-cw" size={13} color="#b5657a" />
          <Text style={styles.phaseLabel}>  Cycle Phase</Text>
        </View>
        <View style={[styles.phasePill, { backgroundColor: pillBg }]}>
          <Text style={[styles.phaseText, { color: phaseColor }]}>{phaseDisplay}</Text>
        </View>
      </View>

      {lastSavedTime && (
        <View style={styles.lastSavedBanner}>
          <Feather name="check-circle" size={12} color="#7a9e7e" />
          <Text style={styles.lastSavedText}>  Last saved at {lastSavedTime}</Text>
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="sun" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  Today's Mood</Text>
        </View>
        <View style={styles.moodGrid}>
          {MOODS.map((mood) => (
            <TouchableOpacity key={mood.label} style={styles.moodTile} onPress={() => setSelectedMood(mood.label)}>
              <View style={[styles.faceBox, selectedMood === mood.label && styles.selectedBox]}>
                <Feather name={mood.icon} size={22} color={selectedMood === mood.label ? '#fff' : '#b5657a'} />
              </View>
              <Text style={[styles.tileLabel, selectedMood === mood.label && styles.tileLabelSelected]}>{mood.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="activity" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  Symptoms</Text>
          <Text style={styles.cardHint}>tap all that apply</Text>
        </View>
        <View style={styles.symptomGrid}>
          {SYMPTOMS.map((s) => (
            <TouchableOpacity
              key={s.label}
              style={[styles.symptomTile, selectedSymptoms.includes(s.label) && styles.symptomTileSelected]}
              onPress={() => toggleSymptom(s.label)}
            >
              <Feather name={s.icon} size={14} color={selectedSymptoms.includes(s.label) ? '#fff' : '#b5657a'} />
              <Text style={[styles.symptomLabel, selectedSymptoms.includes(s.label) && styles.labelSelected]}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="zap" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  Energy Level</Text>
        </View>
        <View style={styles.scaleRow}>
          {[1, 2, 3, 4, 5].map((n) => (
            <TouchableOpacity key={n} style={[styles.scaleButton, selectedEnergy === n && styles.selectedBox]} onPress={() => setSelectedEnergy(n)}>
              <Text style={[styles.scaleText, selectedEnergy === n && styles.labelSelected]}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.scaleLabels}>
          <Text style={styles.scaleLabelText}>Exhausted</Text>
          <Text style={styles.scaleLabelText}>Energised</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="moon" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  Sleep Quality</Text>
        </View>
        <View style={styles.scaleRow}>
          {[1, 2, 3, 4, 5].map((n) => (
            <TouchableOpacity key={n} style={[styles.scaleButton, selectedSleep === n && styles.selectedBox]} onPress={() => setSelectedSleep(n)}>
              <Text style={[styles.scaleText, selectedSleep === n && styles.labelSelected]}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.scaleLabels}>
          <Text style={styles.scaleLabelText}>Poor</Text>
          <Text style={styles.scaleLabelText}>Great</Text>
        </View>
      </View>

      <View style={styles.affirmationCard}>
        <Feather name="feather" size={13} color="#c4a4aa" />
        <Text style={styles.affirmationText}>"Your body is doing its best. So are you."</Text>
      </View>

      <TouchableOpacity style={[styles.logButton, saved && styles.logButtonSaved]} onPress={handleSave}>
        <Feather name={saved ? 'check' : 'check-circle'} size={15} color="#fff" />
        <Text style={styles.logButtonText}>{saved ? '  Saved!' : "  Save Today's Log"}</Text>
      </TouchableOpacity>

      <View style={{ height: 90 }} />
    </ScrollView>
  );
}

// ─── AI CHAT SCREEN ────────────────────────────────────────────────────────────
function AIChatScreen({ cyclePhase }) {
  const [messages, setMessages] = useState([{
    id: 1, role: 'assistant',
    text: "Hi, I'm your SHE health assistant 🌸 I'm here to help you understand your PCOS symptoms, answer your questions, and support your wellbeing. What's on your mind today?",
  }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  const systemPrompt = `You are a compassionate, knowledgeable health assistant inside the SHE app — a PCOS and women's health companion.
${cyclePhase ? `The user is currently in their ${cyclePhase.phase} phase (Day ${cyclePhase.day} of their cycle).` : ''}
Answer questions about PCOS, PCOD, menstrual health, hormones, symptoms. Keep responses warm, concise (3-5 sentences max).`;

  const sendMessage = async (text) => {
    const userText = text || input.trim();
    if (!userText) return;
    const userMsg = { id: Date.now(), role: 'user', text: userText };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile', max_tokens: 1000,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
            { role: 'user', content: userText },
          ],
        }),
      });
      const data = await response.json();
      const reply = data.choices?.[0]?.message?.content || "API Error: " + JSON.stringify(data);
      setMessages(prev => [...prev, { id: Date.now() + 1, role: 'assistant', text: reply }]);
    } catch (e) {
      setMessages(prev => [...prev, { id: Date.now() + 1, role: 'assistant', text: "Error: " + e.message }]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={100}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.chatScroll} showsVerticalScrollIndicator={false}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
        {cyclePhase && (
          <View style={styles.chatPhaseBadge}>
            <Feather name="refresh-cw" size={11} color={cyclePhase.color} />
            <Text style={[styles.chatPhaseBadgeText, { color: cyclePhase.color }]}>
              {' '}AI knows you're in your {cyclePhase.phase} phase
            </Text>
          </View>
        )}
        {messages.length === 1 && (
          <View style={styles.suggestionsContainer}>
            <Text style={styles.suggestionsLabel}>Suggested questions</Text>
            {SUGGESTED_QUESTIONS.map((q) => (
              <TouchableOpacity key={q} style={styles.suggestionPill} onPress={() => sendMessage(q)}>
                <Text style={styles.suggestionText}>{q}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {messages.map((msg) => (
          <View key={msg.id} style={[styles.messageBubble, msg.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
            <Text style={[styles.messageText, msg.role === 'user' ? styles.userText : styles.assistantText]}>{msg.text}</Text>
          </View>
        ))}
        {loading && <View style={styles.assistantBubble}><Text style={styles.assistantText}>Thinking...</Text></View>}
        <View style={{ height: 100 }} />
      </ScrollView>
      <View style={styles.chatInputRow}>
        <TextInput
          style={styles.chatInput} placeholder="Ask anything about PCOS..."
          placeholderTextColor="#c4a4aa" value={input} onChangeText={setInput} multiline
        />
        <TouchableOpacity
          style={[styles.sendButton, (!input.trim() || loading) && styles.sendButtonDisabled]}
          onPress={() => sendMessage()} disabled={!input.trim() || loading}
        >
          <Feather name="send" size={18} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ─── PDF REPORT GENERATOR ─────────────────────────────────────────────────────
async function generateDoctorReport(logs, cyclePhase) {
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const moodCounts = {};
  MOODS.forEach(m => { moodCounts[m.label] = 0; });
  logs.forEach(l => { if (l.mood) moodCounts[l.mood]++; });
  const avgEnergy = logs.filter(l => l.energy).length > 0
    ? (logs.reduce((s, l) => s + (l.energy || 0), 0) / logs.filter(l => l.energy).length).toFixed(1) : 'N/A';
  const avgSleep = logs.filter(l => l.sleep).length > 0
    ? (logs.reduce((s, l) => s + (l.sleep || 0), 0) / logs.filter(l => l.sleep).length).toFixed(1) : 'N/A';
  const symptomCounts = {};
  logs.forEach(l => (l.symptoms || []).forEach(s => { symptomCounts[s] = (symptomCounts[s] || 0) + 1; }));
  const topSymptoms = Object.entries(symptomCounts).sort((a, b) => b[1] - a[1]);
  const logRows = logs.map(l => `<tr><td>${l.date}</td><td><span class="mood-badge" style="background:${moodColor[l.mood] || '#eee'}">${l.mood || '—'}</span></td><td>${(l.symptoms || []).join(', ') || '—'}</td><td>${l.energy ? l.energy + '/5' : '—'}</td><td>${l.sleep ? l.sleep + '/5' : '—'}</td></tr>`).join('');
  const symptomRows = topSymptoms.map(([s, c]) => `<div class="symptom-bar-row"><span class="symptom-name">${s}</span><div class="symptom-track"><div class="symptom-fill" style="width:${(c / logs.length) * 100}%"></div></div><span class="symptom-count">${c}× in ${logs.length} days</span></div>`).join('');
  const phaseDescriptions = {
    Menstrual: 'Shedding phase. Patient may experience cramping, fatigue, and low energy.',
    Follicular: 'Rising estrogen. Energy and mood typically improve during this phase.',
    Ovulation: 'Peak estrogen. Patient may feel most energetic and confident.',
    Luteal: 'Progesterone dominant. Common symptoms include bloating, cravings, and mood shifts.',
  };
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>*{margin:0;padding:0;box-sizing:border-box;}body{font-family:Georgia,serif;color:#3d2b2b;background:#fff;padding:40px;}.header{border-bottom:2px solid #b5657a;padding-bottom:20px;margin-bottom:30px;}.app-name{font-size:42px;color:#b5657a;letter-spacing:12px;font-weight:300;}.report-title{font-size:16px;color:#7a4a52;margin-top:6px;letter-spacing:2px;}.generated{font-size:12px;color:#b09898;margin-top:4px;}.section{margin-bottom:30px;}.section-title{font-size:15px;font-weight:bold;color:#b5657a;border-left:4px solid #b5657a;padding-left:10px;margin-bottom:14px;}.stats-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;}.stat-box{background:#fff5f7;border-radius:10px;padding:16px;text-align:center;}.stat-value{font-size:28px;font-weight:300;color:#b5657a;}.stat-label{font-size:11px;color:#b09898;margin-top:4px;}.phase-box{background:#fff5f7;border-left:4px solid #b5657a;border-radius:8px;padding:16px;margin-bottom:20px;}.phase-name{font-size:18px;color:#b5657a;font-weight:bold;}.phase-desc{font-size:13px;color:#7a4a52;margin-top:6px;line-height:1.6;}table{width:100%;border-collapse:collapse;font-size:13px;}th{background:#b5657a;color:white;padding:10px 12px;text-align:left;}td{padding:9px 12px;border-bottom:1px solid #f0d5db;vertical-align:top;}tr:nth-child(even) td{background:#fff9fa;}.mood-badge{padding:3px 10px;border-radius:12px;font-size:12px;color:#3d2b2b;}.symptom-bar-row{display:flex;align-items:center;gap:12px;margin-bottom:10px;}.symptom-name{width:110px;font-size:13px;color:#3d2b2b;}.symptom-track{flex:1;height:8px;background:#f0d5db;border-radius:4px;}.symptom-fill{height:8px;background:#b5657a;border-radius:4px;}.symptom-count{font-size:12px;color:#b09898;width:100px;}.footer{margin-top:40px;border-top:1px solid #f0d5db;padding-top:16px;font-size:11px;color:#b09898;line-height:1.8;}.disclaimer{background:#fff5f7;border-radius:8px;padding:14px;font-size:12px;color:#7a4a52;margin-top:20px;line-height:1.7;}</style></head><body><div class="header"><div class="app-name">she</div><div class="report-title">HEALTH SUMMARY REPORT</div><div class="generated">Generated on ${today} · Last ${logs.length} days of data</div></div>${cyclePhase ? `<div class="section"><div class="section-title">Current Cycle Phase</div><div class="phase-box"><div class="phase-name">${cyclePhase.phase} Phase · Day ${cyclePhase.day}</div><div class="phase-desc">${phaseDescriptions[cyclePhase.phase] || ''}</div></div></div>` : ''}<div class="section"><div class="section-title">Weekly Overview</div><div class="stats-grid"><div class="stat-box"><div class="stat-value">${logs.length}</div><div class="stat-label">Days Logged</div></div><div class="stat-box"><div class="stat-value">${avgEnergy}</div><div class="stat-label">Avg Energy (out of 5)</div></div><div class="stat-box"><div class="stat-value">${avgSleep}</div><div class="stat-label">Avg Sleep Quality (out of 5)</div></div></div></div>${topSymptoms.length > 0 ? `<div class="section"><div class="section-title">Symptom Frequency</div>${symptomRows}</div>` : ''}<div class="section"><div class="section-title">Daily Log</div><table><thead><tr><th>Date</th><th>Mood</th><th>Symptoms</th><th>Energy</th><th>Sleep</th></tr></thead><tbody>${logRows}</tbody></table></div><div class="disclaimer"><strong>Note for Healthcare Provider:</strong> This report was self-generated by the patient using the SHE app, a personal PCOS health tracking tool.</div><div class="footer">Generated by SHE — PCOS Health Companion · Data is self-reported and for informational purposes only</div></body></html>`;
  try {
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Share your SHE Health Report', UTI: 'com.adobe.pdf' });
  } catch (e) { alert('Could not generate report: ' + e.message); }
}

// ─── INSIGHTS SCREEN ───────────────────────────────────────────────────────────
function InsightsScreen({ cyclePhase, uid }) {
  const K = keys(uid);
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    const loadLogs = async () => {
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        const logKeys = allKeys
          .filter(k => k.startsWith(K.logPrefix))
          .sort().reverse().slice(0, 7);
        const pairs = await AsyncStorage.multiGet(logKeys);
        setLogs(pairs.map(([key, val]) => val ? { ...JSON.parse(val), key } : null).filter(Boolean));
      } catch (e) { console.log('Error loading logs:', e); }
    };
    loadLogs();
  }, [uid]);

  const moodCounts = {};
  MOODS.forEach(m => { moodCounts[m.label] = 0; });
  logs.forEach(log => { if (log.mood) moodCounts[log.mood] = (moodCounts[log.mood] || 0) + 1; });
  const maxMoodCount = Math.max(...Object.values(moodCounts), 1);
  const avgEnergy = logs.filter(l => l.energy).length > 0 ? (logs.reduce((sum, l) => sum + (l.energy || 0), 0) / logs.filter(l => l.energy).length).toFixed(1) : null;
  const avgSleep  = logs.filter(l => l.sleep).length  > 0 ? (logs.reduce((sum, l) => sum + (l.sleep  || 0), 0) / logs.filter(l => l.sleep).length).toFixed(1)  : null;
  const symptomCounts = {};
  logs.forEach(log => { (log.symptoms || []).forEach(s => { symptomCounts[s] = (symptomCounts[s] || 0) + 1; }); });
  const topSymptoms = Object.entries(symptomCounts).sort((a, b) => b[1] - a[1]).slice(0, 4);

  return (
    <ScrollView contentContainerStyle={styles.insightsScroll} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Text style={[styles.insightsTitle, { marginBottom: 0 }]}>Last 7 Days</Text>
        {logs.length > 0 && (
          <TouchableOpacity style={styles.reportButton} onPress={() => generateDoctorReport(logs, cyclePhase)}>
            <Feather name="file-text" size={13} color="#fff" />
            <Text style={styles.reportButtonText}>  Export PDF</Text>
          </TouchableOpacity>
        )}
      </View>

      {logs.length === 0 ? (
        <View style={styles.emptyState}>
          <Feather name="bar-chart-2" size={48} color="#f0d5db" />
          <Text style={styles.emptyTitle}>No data yet</Text>
          <Text style={styles.emptyText}>Start logging daily on the Home screen and your patterns will appear here.</Text>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Feather name="smile" size={15} color="#b5657a" />
              <Text style={styles.cardTitle}>  Mood This Week</Text>
            </View>
            <View style={styles.chartContainer}>
              {MOODS.map((mood) => {
                const count = moodCounts[mood.label] || 0;
                const barHeight = Math.max((count / maxMoodCount) * 90, count > 0 ? 8 : 3);
                return (
                  <View key={mood.label} style={styles.chartBar}>
                    <Text style={styles.chartCount}>{count > 0 ? count : ''}</Text>
                    <View style={styles.chartBarTrack}>
                      <View style={[styles.chartBarFill, { height: barHeight, backgroundColor: count > 0 ? moodColor[mood.label] : '#f0d5db' }]} />
                    </View>
                    <Text style={styles.chartLabel}>{mood.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Feather name="trending-up" size={15} color="#b5657a" />
              <Text style={styles.cardTitle}>  Weekly Averages</Text>
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Feather name="zap" size={18} color="#b5657a" />
                <Text style={styles.statValue}>{avgEnergy ?? '–'}</Text>
                <Text style={styles.statLabel}>Avg Energy</Text>
                {avgEnergy && <View style={styles.statBarTrack}><View style={[styles.statBarFill, { width: `${(avgEnergy / 5) * 100}%`, backgroundColor: '#f0c97a' }]} /></View>}
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBox}>
                <Feather name="moon" size={18} color="#b5657a" />
                <Text style={styles.statValue}>{avgSleep ?? '–'}</Text>
                <Text style={styles.statLabel}>Avg Sleep</Text>
                {avgSleep && <View style={styles.statBarTrack}><View style={[styles.statBarFill, { width: `${(avgSleep / 5) * 100}%`, backgroundColor: '#a0a8c8' }]} /></View>}
              </View>
            </View>
          </View>

          {topSymptoms.length > 0 && (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Feather name="activity" size={15} color="#b5657a" />
                <Text style={styles.cardTitle}>  Top Symptoms</Text>
              </View>
              {topSymptoms.map(([symptom, count]) => (
                <View key={symptom} style={styles.symptomRow}>
                  <Text style={styles.symptomRowLabel}>{symptom}</Text>
                  <View style={styles.symptomRowTrack}>
                    <View style={[styles.symptomRowFill, { width: `${(count / logs.length) * 100}%` }]} />
                  </View>
                  <Text style={styles.symptomRowCount}>{count}×</Text>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.insightsSectionTitle}>Daily Logs</Text>
          {logs.map((log) => (
            <View key={log.key} style={styles.logCard}>
              <View style={styles.logCardHeader}>
                <Text style={styles.logDate}>{log.date}</Text>
                <View style={[styles.moodDot, { backgroundColor: moodColor[log.mood] || '#e0e0e0' }]} />
                <Text style={styles.logMoodLabel}>{log.mood}</Text>
              </View>
              {log.symptoms?.length > 0 && (
                <View style={styles.logSymptoms}>
                  {log.symptoms.map(s => (<View key={s} style={styles.logSymptomPill}><Text style={styles.logSymptomText}>{s}</Text></View>))}
                </View>
              )}
              <View style={styles.logScores}>
                {log.energy && <View style={styles.logScore}><Feather name="zap" size={12} color="#b5657a" /><Text style={styles.logScoreText}> Energy {log.energy}/5</Text></View>}
                {log.sleep  && <View style={styles.logScore}><Feather name="moon" size={12} color="#b5657a" /><Text style={styles.logScoreText}> Sleep {log.sleep}/5</Text></View>}
              </View>
            </View>
          ))}
        </>
      )}
      <View style={{ height: 90 }} />
    </ScrollView>
  );
}

// ─── JOURNAL SCREEN ────────────────────────────────────────────────────────────
function JournalScreen({ uid }) {
  const K = keys(uid);
  const [entry, setEntry] = useState('');
  const [saved, setSaved] = useState(false);
  const [pastEntries, setPastEntries] = useState([]);
  const [view, setView] = useState('write');

  useEffect(() => {
    const loadJournal = async () => {
      try {
        const todayRaw = await AsyncStorage.getItem(K.journalToday);
        if (todayRaw) { const d = JSON.parse(todayRaw); setEntry(d.text || ''); }
        const allKeys = await AsyncStorage.getAllKeys();
        const journalKeys = allKeys
          .filter(k => k.startsWith(K.journalPrefix))
          .sort().reverse().slice(0, 7);
        const pairs = await AsyncStorage.multiGet(journalKeys);
        setPastEntries(pairs.map(([key, val]) => val ? { ...JSON.parse(val), key } : null).filter(Boolean));
      } catch (e) { console.log('Error loading journal:', e); }
    };
    loadJournal();
  }, [uid]);

  const handleSave = async () => {
    if (!entry.trim()) { alert('Please write something before saving.'); return; }
    try {
      const data = {
        text: entry.trim(), date: TODAY_DATE,
        savedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      };
      await AsyncStorage.setItem(K.journalToday, JSON.stringify(data));
      setPastEntries(prev => {
        const filtered = prev.filter(e => e.key !== K.journalToday);
        return [{ ...data, key: K.journalToday }, ...filtered].slice(0, 7);
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) { alert('Could not save. Please try again.'); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={100}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.journalTabs}>
          <TouchableOpacity style={[styles.journalTab, view === 'write' && styles.journalTabActive]} onPress={() => setView('write')}>
            <Feather name="edit-3" size={13} color={view === 'write' ? '#fff' : '#b5657a'} />
            <Text style={[styles.journalTabText, view === 'write' && styles.journalTabTextActive]}>{'  '}Today</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.journalTab, view === 'history' && styles.journalTabActive]} onPress={() => setView('history')}>
            <Feather name="clock" size={13} color={view === 'history' ? '#fff' : '#b5657a'} />
            <Text style={[styles.journalTabText, view === 'history' && styles.journalTabTextActive]}>{'  '}Past Entries</Text>
          </TouchableOpacity>
        </View>

        {view === 'write' ? (
          <>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Feather name="edit-3" size={15} color="#b5657a" />
                <Text style={styles.cardTitle}>  {TODAY_DATE}</Text>
              </View>
              <TextInput style={styles.journalInput} placeholder="How are you feeling today? Write freely — this is just for you..." placeholderTextColor="#c4a4aa" value={entry} onChangeText={setEntry} multiline textAlignVertical="top" />
              <Text style={styles.journalCharCount}>{entry.length} characters</Text>
            </View>
            <View style={styles.affirmationCard}>
              <Feather name="feather" size={13} color="#c4a4aa" />
              <Text style={styles.affirmationText}>"Writing is how we make sense of what we feel."</Text>
            </View>
            <TouchableOpacity style={[styles.logButton, saved && styles.logButtonSaved]} onPress={handleSave}>
              <Feather name={saved ? 'check' : 'save'} size={15} color="#fff" />
              <Text style={styles.logButtonText}>{saved ? '  Saved!' : "  Save Entry"}</Text>
            </TouchableOpacity>
          </>
        ) : (
          pastEntries.length === 0 ? (
            <View style={styles.emptyState}>
              <Feather name="book" size={48} color="#f0d5db" />
              <Text style={styles.emptyTitle}>No entries yet</Text>
              <Text style={styles.emptyText}>Start writing today and your journal history will appear here.</Text>
            </View>
          ) : (
            pastEntries.map((item) => (
              <View key={item.key} style={styles.journalEntryCard}>
                <View style={styles.logCardHeader}>
                  <Feather name="book-open" size={13} color="#c4a4aa" />
                  <Text style={styles.logDate}>  {item.date}</Text>
                  <Text style={styles.journalEntryTime}>{item.savedAt}</Text>
                </View>
                <Text style={styles.journalEntryText} numberOfLines={4}>{item.text}</Text>
              </View>
            ))
          )
        )}
        <View style={{ height: 90 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── PROFILE SCREEN ────────────────────────────────────────────────────────────
function ProfileScreen({ onCycleUpdate, user, uid }) {
  const K = keys(uid);
  const [cycleStart, setCycleStart] = useState('');
  const [saved, setSaved] = useState(false);
  const [currentPhase, setCurrentPhase] = useState(null);
  const [inputError, setInputError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const stored = await AsyncStorage.getItem(K.cycleStart);
        if (stored) { setCycleStart(stored); setCurrentPhase(getCyclePhase(stored)); }
      } catch (e) { console.log('Error loading cycle date:', e); }
    };
    load();
  }, [uid]);

  const validateAndSave = async () => {
    setInputError('');
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(cycleStart)) { setInputError('Please enter a date in YYYY-MM-DD format, e.g. 2026-03-01'); return; }
    const parsed = new Date(cycleStart);
    if (isNaN(parsed.getTime())) { setInputError("That doesn't look like a valid date."); return; }
    if (parsed > new Date()) { setInputError("Start date can't be in the future."); return; }
    try {
      await AsyncStorage.setItem(K.cycleStart, cycleStart);
      const phase = getCyclePhase(cycleStart);
      setCurrentPhase(phase);
      onCycleUpdate(phase);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) { alert('Could not save. Please try again.'); }
  };

  const handleSignOut = async () => {
    try { await signOut(auth); } catch (e) { alert('Error signing out.'); }
  };

  const PHASE_INFO = {
    Menstrual:  { desc: 'Your body is shedding the uterine lining. Rest, warmth, and iron-rich foods help most right now.', icon: 'droplet' },
    Follicular: { desc: 'Estrogen is rising. Energy and mood often improve — a great time for new projects and social plans.', icon: 'sun' },
    Ovulation:  { desc: 'Peak energy and confidence. Your body is at its most fertile and outward-facing.', icon: 'zap' },
    Luteal:     { desc: 'Progesterone rises then falls. Cravings, bloating and mood shifts are common — be gentle with yourself.', icon: 'moon' },
  };
  const phaseInfo = currentPhase ? PHASE_INFO[currentPhase.phase] : null;

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="user" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  My Account</Text>
        </View>
        <View style={styles.accountRow}>
          <View style={styles.accountAvatar}>
            <Text style={styles.accountAvatarText}>{user?.email?.[0]?.toUpperCase() || 'S'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.accountEmail}>{user?.email || 'user@example.com'}</Text>
            <Text style={styles.accountSub}>SHE member</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
          <Feather name="log-out" size={14} color="#b5657a" />
          <Text style={styles.signOutText}>  Sign Out</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="calendar" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  Cycle Setup</Text>
        </View>
        <Text style={styles.profileHint}>When did your last period start? Enter the date below to unlock your real cycle phase across the app.</Text>
        <TextInput
          style={[styles.cycleInput, inputError ? styles.cycleInputError : null]}
          placeholder="YYYY-MM-DD  (e.g. 2026-03-01)" placeholderTextColor="#c4a4aa"
          value={cycleStart} onChangeText={(t) => { setCycleStart(t); setInputError(''); }}
          keyboardType="numeric" maxLength={10}
        />
        {inputError ? <Text style={styles.inputErrorText}>{inputError}</Text> : null}
        <TouchableOpacity style={[styles.logButton, { alignSelf: 'flex-start', marginTop: 4 }, saved && styles.logButtonSaved]} onPress={validateAndSave}>
          <Feather name={saved ? 'check' : 'save'} size={14} color="#fff" />
          <Text style={styles.logButtonText}>{saved ? '  Saved!' : '  Save Cycle Date'}</Text>
        </TouchableOpacity>
      </View>

      {currentPhase && phaseInfo && (
        <View style={[styles.card, { borderLeftWidth: 4, borderLeftColor: currentPhase.color }]}>
          <View style={styles.cardHeader}>
            <Feather name={phaseInfo.icon} size={15} color={currentPhase.color} />
            <Text style={[styles.cardTitle, { color: currentPhase.color }]}>{'  '}{currentPhase.phase} Phase · Day {currentPhase.day}</Text>
          </View>
          <Text style={styles.phaseDescText}>{phaseInfo.desc}</Text>
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Feather name="info" size={15} color="#b5657a" />
          <Text style={styles.cardTitle}>  Cycle Phase Guide</Text>
        </View>
        {[
          { name: 'Menstrual',  days: 'Days 1–5',   color: '#c4a4aa', desc: 'Bleeding, rest needed' },
          { name: 'Follicular', days: 'Days 6–13',  color: '#e0a84a', desc: 'Rising energy & estrogen' },
          { name: 'Ovulation',  days: 'Days 14–16', color: '#5aaa7e', desc: 'Peak energy & confidence' },
          { name: 'Luteal',     days: 'Days 17–28', color: '#7a8ec4', desc: 'PMS window, wind down' },
        ].map((p) => (
          <View key={p.name} style={styles.phaseGuideRow}>
            <View style={[styles.phaseGuideDot, { backgroundColor: p.color }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.phaseGuideName}>{p.name} <Text style={styles.phaseGuideDays}>({p.days})</Text></Text>
              <Text style={styles.phaseGuideDesc}>{p.desc}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={{ height: 90 }} />
    </ScrollView>
  );
}

// ─── MAIN APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const [user, setUser] = useState(undefined);
  const [activeTab, setActiveTab] = useState('Home');
  const [cyclePhase, setCyclePhase] = useState(null);

  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser ?? null);
      setCyclePhase(null);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;
    const K = keys(user.uid);
    const loadCycle = async () => {
      try {
        const stored = await AsyncStorage.getItem(K.cycleStart);
        if (stored) setCyclePhase(getCyclePhase(stored));
      } catch (e) { console.log('Error loading cycle:', e); }
    };
    loadCycle();
  }, [user]);

  if (user === undefined) {
    return (
      <View style={styles.splashLoader}>
        <Text style={styles.authAppName}>she</Text>
        <ActivityIndicator color="#b5657a" style={{ marginTop: 20 }} />
      </View>
    );
  }

  if (user === null) return <AuthScreen />;

  const uid = user.uid;

  const renderScreen = () => {
    switch (activeTab) {
      case 'Home':     return <HomeScreen cyclePhase={cyclePhase} uid={uid} />;
      case 'Insights': return <InsightsScreen cyclePhase={cyclePhase} uid={uid} />;
      case 'AI Chat':  return <AIChatScreen cyclePhase={cyclePhase} />;
      case 'Journal':  return <JournalScreen uid={uid} />;
      case 'Profile':  return <ProfileScreen onCycleUpdate={setCyclePhase} user={user} uid={uid} />;
      default:         return <HomeScreen cyclePhase={cyclePhase} uid={uid} />;
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.appName}>she</Text>
          <Text style={styles.dateText}>{today}</Text>
        </View>
        <TouchableOpacity style={styles.profileButton} onPress={() => setActiveTab('Profile')}>
          <Feather name="user" size={18} color="#b5657a" />
        </TouchableOpacity>
      </View>
      <View style={{ flex: 1 }}>{renderScreen()}</View>
      <View style={styles.bottomNav}>
        {NAV_ITEMS.map((item) => (
          <TouchableOpacity key={item.label} style={styles.navItem} onPress={() => setActiveTab(item.label)}>
            <Feather name={item.icon} size={20} color={activeTab === item.label ? '#b5657a' : '#d4b8bc'} />
            <Text style={[styles.navLabel, activeTab === item.label && styles.navLabelActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

// ─── STYLES ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: '#fdf6f0' },
  splashLoader: { flex: 1, backgroundColor: '#fdf6f0', alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 60, paddingHorizontal: 20, paddingBottom: 12, backgroundColor: '#fdf6f0',
  },
  appName:      { fontSize: 32, fontWeight: '300', color: '#b5657a', letterSpacing: 10 },
  dateText:     { fontSize: 11, color: '#c4a4aa', letterSpacing: 1, marginTop: 2 },
  profileButton:{
    width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#b5657a', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 3,
  },
  scrollContent:   { paddingHorizontal: 16, paddingTop: 8 },
  lastSavedBanner: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0f7f1',
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8,
    marginBottom: 12, borderWidth: 1, borderColor: '#c8e6c9',
  },
  lastSavedText: { fontSize: 12, color: '#7a9e7e' },
  phaseBanner: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#fff5f7', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 11,
    marginBottom: 14, borderWidth: 1, borderColor: '#f0d5db',
  },
  phaseLeft:  { flexDirection: 'row', alignItems: 'center' },
  phaseLabel: { fontSize: 13, color: '#7a4a52', fontWeight: '500' },
  phasePill:  { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 },
  phaseText:  { fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: '#ffffff', borderRadius: 18, padding: 18, marginBottom: 14,
    shadowColor: '#c4a4aa', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 3,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  cardTitle:  { fontSize: 14, fontWeight: '600', color: '#3d2b2b' },
  cardHint:   { fontSize: 11, color: '#c4a4aa', marginLeft: 'auto', fontStyle: 'italic' },
  moodGrid:   { flexDirection: 'row', justifyContent: 'space-between' },
  moodTile:   { alignItems: 'center', gap: 6 },
  faceBox: {
    width: 48, height: 48, borderRadius: 14, backgroundColor: '#fdf0f3',
    borderWidth: 1, borderColor: '#f0d5db', alignItems: 'center', justifyContent: 'center',
  },
  selectedBox:       { backgroundColor: '#b5657a', borderColor: '#b5657a' },
  tileLabel:         { fontSize: 11, color: '#7a4a52' },
  tileLabelSelected: { color: '#b5657a', fontWeight: '600' },
  symptomGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  symptomTile: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fdf0f3',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
    borderWidth: 1, borderColor: '#f0d5db', gap: 6,
  },
  symptomTileSelected: { backgroundColor: '#b5657a', borderColor: '#b5657a' },
  symptomLabel:        { fontSize: 12, color: '#7a4a52' },
  labelSelected:       { color: '#fff' },
  scaleRow:    { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  scaleButton: {
    flex: 1, marginHorizontal: 3, height: 36, borderRadius: 9,
    backgroundColor: '#fdf0f3', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#f0d5db',
  },
  scaleText:      { fontSize: 13, color: '#b5657a', fontWeight: '600' },
  scaleLabels:    { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  scaleLabelText: { fontSize: 10, color: '#c4a4aa' },
  affirmationCard: {
    backgroundColor: '#fff5f7', borderRadius: 16, padding: 18,
    alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: '#f0d5db',
  },
  affirmationText: { fontSize: 13, color: '#b5657a', fontStyle: 'italic', lineHeight: 20, marginTop: 8, textAlign: 'center' },
  logButton: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#b5657a', borderRadius: 12, paddingVertical: 11, paddingHorizontal: 28, marginBottom: 4,
    shadowColor: '#b5657a', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4,
  },
  logButtonSaved: { backgroundColor: '#7a9e7e' },
  logButtonText:  { color: '#fff', fontSize: 13, fontWeight: '600', letterSpacing: 0.4 },
  chatScroll: { paddingHorizontal: 16, paddingTop: 16 },
  chatPhaseBadge: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff5f7',
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6,
    marginBottom: 14, alignSelf: 'flex-start', borderWidth: 1, borderColor: '#f0d5db',
  },
  chatPhaseBadgeText:   { fontSize: 11, fontWeight: '500' },
  suggestionsContainer: { marginBottom: 20 },
  suggestionsLabel:     { fontSize: 12, color: '#c4a4aa', marginBottom: 10, fontStyle: 'italic' },
  suggestionPill: {
    backgroundColor: '#fff5f7', borderRadius: 20, paddingHorizontal: 16,
    paddingVertical: 10, marginBottom: 8, borderWidth: 1, borderColor: '#f0d5db',
  },
  suggestionText:  { fontSize: 13, color: '#b5657a' },
  messageBubble:   { maxWidth: '80%', borderRadius: 16, padding: 12, marginBottom: 10 },
  userBubble:      { alignSelf: 'flex-end', backgroundColor: '#b5657a', borderBottomRightRadius: 4 },
  assistantBubble: {
    alignSelf: 'flex-start', backgroundColor: '#ffffff', borderBottomLeftRadius: 4,
    shadowColor: '#c4a4aa', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 2,
  },
  messageText:      { fontSize: 14, lineHeight: 20 },
  userText:         { color: '#fff' },
  assistantText:    { color: '#3d2b2b' },
  chatInputRow: {
    flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#f5e6e9', gap: 10, marginBottom: 80,
  },
  chatInput: {
    flex: 1, backgroundColor: '#fdf0f3', borderRadius: 20, paddingHorizontal: 16,
    paddingVertical: 10, fontSize: 14, color: '#3d2b2b', borderWidth: 1, borderColor: '#f0d5db', maxHeight: 100,
  },
  sendButton:         { width: 42, height: 42, borderRadius: 21, backgroundColor: '#b5657a', alignItems: 'center', justifyContent: 'center' },
  sendButtonDisabled: { backgroundColor: '#e8c4cc' },
  bottomNav: {
    position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row',
    backgroundColor: '#ffffff', paddingVertical: 10, paddingBottom: 20,
    borderTopWidth: 1, borderTopColor: '#f5e6e9',
    shadowColor: '#b5657a', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 10,
  },
  navItem:        { flex: 1, alignItems: 'center', gap: 3 },
  navLabel:       { fontSize: 10, color: '#d4b8bc' },
  navLabelActive: { color: '#b5657a', fontWeight: '600' },
  insightsScroll: { paddingHorizontal: 16, paddingTop: 8 },
  insightsTitle:  { fontSize: 18, fontWeight: '600', color: '#3d2b2b', marginBottom: 16 },
  emptyState:     { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyTitle:     { fontSize: 18, fontWeight: '600', color: '#3d2b2b' },
  emptyText:      { fontSize: 13, color: '#b09898', textAlign: 'center', lineHeight: 20 },
  logCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 12,
    shadowColor: '#c4a4aa', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 2,
  },
  logCardHeader:  { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  logDate:        { fontSize: 13, color: '#c4a4aa', flex: 1 },
  moodDot:        { width: 10, height: 10, borderRadius: 5 },
  logMoodLabel:   { fontSize: 13, fontWeight: '600', color: '#3d2b2b' },
  logSymptoms:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  logSymptomPill: { backgroundColor: '#fdf0f3', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: '#f0d5db' },
  logSymptomText: { fontSize: 11, color: '#b5657a' },
  logScores:      { flexDirection: 'row', gap: 16 },
  logScore:       { flexDirection: 'row', alignItems: 'center' },
  logScoreText:   { fontSize: 12, color: '#7a4a52' },
  profileHint:    { fontSize: 13, color: '#b09898', lineHeight: 20, marginBottom: 14 },
  cycleInput: {
    backgroundColor: '#fdf0f3', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12,
    fontSize: 14, color: '#3d2b2b', borderWidth: 1, borderColor: '#f0d5db', marginBottom: 12,
  },
  cycleInputError: { borderColor: '#e8a0a8' },
  inputErrorText:  { fontSize: 12, color: '#b5657a', marginBottom: 10, marginTop: -8 },
  phaseDescText:   { fontSize: 13, color: '#5a4040', lineHeight: 20 },
  phaseGuideRow:   { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14 },
  phaseGuideDot:   { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  phaseGuideName:  { fontSize: 13, fontWeight: '600', color: '#3d2b2b' },
  phaseGuideDays:  { fontWeight: '400', color: '#c4a4aa' },
  phaseGuideDesc:  { fontSize: 12, color: '#b09898', marginTop: 2 },
  journalTabs:     { flexDirection: 'row', gap: 10, marginBottom: 16 },
  journalTab: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 10, borderRadius: 12, backgroundColor: '#fdf0f3', borderWidth: 1, borderColor: '#f0d5db',
  },
  journalTabActive:     { backgroundColor: '#b5657a', borderColor: '#b5657a' },
  journalTabText:       { fontSize: 13, color: '#b5657a', fontWeight: '600' },
  journalTabTextActive: { color: '#fff' },
  journalInput: {
    fontSize: 14, color: '#3d2b2b', lineHeight: 22, minHeight: 180, textAlignVertical: 'top',
    borderWidth: 1, borderColor: '#f0d5db', backgroundColor: '#fdf9f6', borderRadius: 12, padding: 14, marginBottom: 8,
  },
  journalCharCount:  { fontSize: 11, color: '#c4a4aa', textAlign: 'right' },
  journalEntryCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 12,
    shadowColor: '#c4a4aa', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 2,
  },
  journalEntryTime: { fontSize: 12, color: '#c4a4aa', marginLeft: 'auto' },
  journalEntryText: { fontSize: 13, color: '#5a4040', lineHeight: 21 },
  insightsSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3d2b2b', marginBottom: 12, marginTop: 4 },
  chartContainer:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 130, paddingTop: 10 },
  chartBar:         { flex: 1, alignItems: 'center', gap: 4 },
  chartCount:       { fontSize: 11, color: '#b5657a', fontWeight: '600', height: 16 },
  chartBarTrack:    { width: 28, height: 90, justifyContent: 'flex-end', alignItems: 'center' },
  chartBarFill:     { width: 28, borderRadius: 6 },
  chartLabel:       { fontSize: 10, color: '#b09898', textAlign: 'center' },
  statsRow:         { flexDirection: 'row', alignItems: 'center' },
  statBox:          { flex: 1, alignItems: 'center', gap: 4 },
  statDivider:      { width: 1, height: 70, backgroundColor: '#f0d5db', marginHorizontal: 8 },
  statValue:        { fontSize: 28, fontWeight: '300', color: '#3d2b2b' },
  statLabel:        { fontSize: 11, color: '#c4a4aa' },
  statBarTrack:     { width: '80%', height: 6, backgroundColor: '#f0d5db', borderRadius: 3, overflow: 'hidden' },
  statBarFill:      { height: 6, borderRadius: 3 },
  symptomRow:       { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  symptomRowLabel:  { fontSize: 13, color: '#3d2b2b', width: 90 },
  symptomRowTrack:  { flex: 1, height: 8, backgroundColor: '#f0d5db', borderRadius: 4, overflow: 'hidden' },
  symptomRowFill:   { height: 8, backgroundColor: '#b5657a', borderRadius: 4 },
  symptomRowCount:  { fontSize: 12, color: '#b5657a', fontWeight: '600', width: 24, textAlign: 'right' },
  reportButton:     { flexDirection: 'row', alignItems: 'center', backgroundColor: '#b5657a', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  reportButtonText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  authContainer: { flex: 1, backgroundColor: '#fdf6f0' },
  authScroll:    { flexGrow: 1, paddingHorizontal: 24, paddingTop: 80, paddingBottom: 40 },
  authHeader:    { alignItems: 'center', marginBottom: 40 },
  authAppName:   { fontSize: 52, fontWeight: '300', color: '#b5657a', letterSpacing: 14 },
  authTagline:   { fontSize: 13, color: '#c4a4aa', letterSpacing: 2, marginTop: 6 },
  authCard: {
    backgroundColor: '#fff', borderRadius: 24, padding: 24,
    shadowColor: '#c4a4aa', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 16, elevation: 5,
  },
  authTitle:    { fontSize: 22, fontWeight: '600', color: '#3d2b2b', marginBottom: 6 },
  authSubtitle: { fontSize: 13, color: '#b09898', lineHeight: 20, marginBottom: 24 },
  authInputGroup:   { marginBottom: 16 },
  authInputLabel:   { fontSize: 12, color: '#7a4a52', fontWeight: '600', marginBottom: 6, letterSpacing: 0.5 },
  authInputWrapper: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fdf0f3',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    borderWidth: 1, borderColor: '#f0d5db',
  },
  authInputIcon: { marginRight: 8 },
  authInput:     { flex: 1, fontSize: 14, color: '#3d2b2b' },
  forgotLink:     { alignSelf: 'flex-end', marginBottom: 16, marginTop: -8 },
  forgotLinkText: { fontSize: 12, color: '#b5657a', fontWeight: '600' },
  authErrorBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff0f3',
    borderRadius: 10, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: '#f0d5db',
  },
  authErrorText: { fontSize: 13, color: '#b5657a', flex: 1 },
  authSuccessBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0f7f1',
    borderRadius: 10, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: '#c8e6c9',
  },
  authSuccessText: { fontSize: 13, color: '#7a9e7e', flex: 1 },
  authButton: {
    backgroundColor: '#b5657a', borderRadius: 14, paddingVertical: 14,
    alignItems: 'center', marginBottom: 16,
    shadowColor: '#b5657a', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 8, elevation: 4,
  },
  authButtonText:  { color: '#fff', fontSize: 15, fontWeight: '600', letterSpacing: 0.5 },
  authDivider:     { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  authDividerLine: { flex: 1, height: 1, backgroundColor: '#f0d5db' },
  authDividerText: { fontSize: 12, color: '#c4a4aa', marginHorizontal: 12 },
  authSwitchBtn:   { alignItems: 'center' },
  authSwitchText:  { fontSize: 13, color: '#b09898' },
  authSwitchLink:  { color: '#b5657a', fontWeight: '600' },
  authFooter:      { textAlign: 'center', fontSize: 12, color: '#c4a4aa', marginTop: 24 },
  accountRow:        { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  accountAvatar:     { width: 44, height: 44, borderRadius: 22, backgroundColor: '#b5657a', alignItems: 'center', justifyContent: 'center' },
  accountAvatarText: { fontSize: 18, color: '#fff', fontWeight: '600' },
  accountEmail:      { fontSize: 14, color: '#3d2b2b', fontWeight: '500' },
  accountSub:        { fontSize: 12, color: '#c4a4aa', marginTop: 2 },
  signOutButton: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff5f7',
    borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16,
    borderWidth: 1, borderColor: '#f0d5db', alignSelf: 'flex-start',
  },
  signOutText: { fontSize: 13, color: '#b5657a', fontWeight: '600' },
});