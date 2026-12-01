// ============================================================================
// src/utils/eventNotifications.js
// Reliable Background / Closed-App Scheduled Notifications + Hourly Escalation
// Uses Android AlarmManager.setAlarmClock() (delivery: 'alarmClock') so alerts
// fire on time even when the app is closed or phone is in Doze mode.
// ============================================================================

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  computeEventStats,
  daysInMonth,
  MONTH_SHORT,
  toLocalDateKey
} from './helpers';

const CHANNEL_ID = 'secondbrain_calendar_v2';
const VIBRATION_PATTERN = [0, 300, 150, 300, 150, 300];

let handlerConfigured = false;
const notifiedTodayKeys = new Set();

// Serialize syncEventNotifications so overlapping React effect runs never race
// and cancel each other's newly scheduled alarms.
let activeSyncChain = Promise.resolve();
let latestSyncSeq = 0;

export function configureNotifications() {
  if (handlerConfigured) return;
  handlerConfigured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        priority: Notifications.AndroidNotificationPriority.MAX
      })
    });
  } catch (e) {}
}

export async function ensureNotificationChannelAndPermission(requestPrompt = false) {
  try {
    configureNotifications();

    if (Platform.OS === 'android') {
      try {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: 'Calendar & Milestone Alarms',
          description: 'Exact-time reminders for Birthdays, Monthsaries, Anniversaries & Important Dates',
          importance: Notifications.AndroidImportance.MAX,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          vibrationPattern: VIBRATION_PATTERN,
          enableVibrate: true,
          enableLights: true,
          sound: 'default'
        });
      } catch (chanErr) {}
    }

    const current = await Notifications.getPermissionsAsync();
    if (current.granted || current.status === 'granted') {
      return { granted: true, status: current.status || 'granted' };
    }
    if (!requestPrompt) {
      return { granted: false, status: current.status, canAskAgain: current.canAskAgain };
    }

    const req = await Notifications.requestPermissionsAsync();
    return {
      granted: Boolean(req.granted || req.status === 'granted'),
      status: req.status,
      canAskAgain: req.canAskAgain
    };
  } catch (e) {
    return { granted: false, status: 'error', error: e?.message || 'Permission error' };
  }
}

export function parseNotifyTime(notifyTime = '09:00') {
  const m = /^(\d{1,2}):(\d{2})$/.exec((notifyTime || '').trim());
  if (!m) return { hour: 9, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(m[1])));
  const minute = Math.max(0, Math.min(59, Number(m[2])));
  return { hour, minute };
}

export function formatClockTime12h(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  let h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

function buildDateTrigger(slotDate) {
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date: slotDate,
    ...(Platform.OS === 'android'
      ? { channelId: CHANNEL_ID, delivery: 'alarmClock' }
      : {})
  };
}

function buildAlarmContent({ title, body, data }) {
  return {
    title,
    body,
    sound: 'default',
    vibrate: VIBRATION_PATTERN,
    priority: Notifications.AndroidNotificationPriority.MAX,
    interruptionLevel: 'timeSensitive',
    ...(data ? { data } : {})
  };
}

/**
 * Generates upcoming occurrence Dates for an event so repeating milestones
 * (Monthsaries, Birthdays, Anniversaries, Yearly Important Dates) continue
 * alarming automatically even if the user never opens the app between dates.
 */
function getUpcomingOccurrences(ev, now) {
  const firstStats = computeEventStats(ev, now);
  if (!firstStats.nextDate) return [];

  const list = [{ occDate: firstStats.nextDate, stats: firstStats, isPrimaryOccurrence: true }];
  const evType = ev.type || 'IMPORTANT';

  if (evType === 'MONTHSARY') {
    const targetDay = Number(ev.day) || 1;
    let y = firstStats.nextDate.getFullYear();
    let m = firstStats.nextDate.getMonth() + 1;
    // Queue the next 3 months ahead so closed-app monthsaries keep ringing
    for (let step = 1; step <= 3; step++) {
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      const nextOcc = new Date(y, m - 1, Math.min(targetDay, daysInMonth(y, m)));
      const nextStats = computeEventStats(ev, nextOcc);
      list.push({ occDate: nextOcc, stats: nextStats, isPrimaryOccurrence: false });
    }
  } else if (
    (evType === 'BIRTHDAY' || evType === 'ANNIVERSARY' || Boolean(ev.repeatYearly)) &&
    firstStats.daysUntil === 0
  ) {
    // If today is the milestone, also queue next year's date
    const targetDay = Number(ev.day) || 1;
    const m = Number(ev.month) || firstStats.nextDate.getMonth() + 1;
    const nextY = firstStats.nextDate.getFullYear() + 1;
    const nextOcc = new Date(nextY, m - 1, Math.min(targetDay, daysInMonth(nextY, m)));
    const nextStats = computeEventStats(ev, nextOcc);
    list.push({ occDate: nextOcc, stats: nextStats, isPrimaryOccurrence: false });
  }

  return list;
}

/**
 * Computes the next upcoming alert/hourly nudge Date for an event whose alert
 * is active today, mirroring syncEventNotifications's 10:30 PM cutoff.
 */
export function getNextHourlyAlertDate(ev, refDate = new Date()) {
  if (!ev || ev.notifyLeadDays === -1) return null;
  const stats = computeEventStats(ev, refDate);
  if (!stats.nextDate) return null;

  const todayKey = toLocalDateKey(refDate);
  const leadDays = Number.isFinite(Number(ev.notifyLeadDays)) ? Number(ev.notifyLeadDays) : 1;
  const { hour, minute } = parseNotifyTime(ev.notifyTime);
  const offsets = leadDays > 0 ? [leadDays, 0] : [0];

  for (const offset of offsets) {
    const baseFire = new Date(
      stats.nextDate.getFullYear(),
      stats.nextDate.getMonth(),
      stats.nextDate.getDate() - offset,
      hour,
      minute,
      0
    );
    if (toLocalDateKey(baseFire) !== todayKey) continue;

    if (baseFire.getTime() > refDate.getTime() + 5000) {
      return baseFire;
    }
    const nextHour = new Date(refDate.getTime() + 60 * 60 * 1000);
    const endOfFireDay = new Date(
      baseFire.getFullYear(),
      baseFire.getMonth(),
      baseFire.getDate(),
      22,
      30,
      0
    );
    return nextHour.getTime() <= endOfFireDay.getTime() ? nextHour : null;
  }
  return null;
}

export async function sendTestReminderNotification() {
  try {
    const perm = await ensureNotificationChannelAndPermission(true);
    if (!perm.granted) {
      return {
        ok: false,
        error: `Notification permission is "${perm.status}". Enable Notifications in Android App Settings.`
      };
    }

    await Notifications.scheduleNotificationAsync({
      content: buildAlarmContent({
        title: 'SecondBrain Calendar Alert',
        body: 'Exact-time background & hourly alarms are active for all your Calendar dates!'
      }),
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null
    });

    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not trigger notification.' };
  }
}

/**
 * Schedules a real OS AlarmManager notification delaySeconds in the future
 * so the user can close/lock the app and verify background alarm delivery.
 */
export async function sendScheduledTestNotification(delaySeconds = 10) {
  try {
    const perm = await ensureNotificationChannelAndPermission(true);
    if (!perm.granted) {
      return {
        ok: false,
        error: `Notification permission is "${perm.status}". Enable Notifications in Android App Settings.`
      };
    }

    const fireAt = new Date(Date.now() + Math.max(5, delaySeconds) * 1000);
    await Notifications.scheduleNotificationAsync({
      content: buildAlarmContent({
        title: 'Closed-App Alarm Test Worked!',
        body: 'Your Calendar reminders will ring on time even when SecondBrain is closed.',
        data: { section: 'CALENDAR', isTest: true }
      }),
      trigger: buildDateTrigger(fireAt)
    });

    return { ok: true, fireAt };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not schedule background test alarm.' };
  }
}

export async function dismissTrayNotifications() {
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch (e) {}
}

export async function getScheduledEventAlertsSummary() {
  try {
    const list = await Notifications.getAllScheduledNotificationsAsync();
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function getTypeLabel(evType) {
  if (evType === 'BIRTHDAY') return 'Birthday';
  if (evType === 'ANNIVERSARY') return 'Anniversary';
  if (evType === 'MONTHSARY') return 'Monthsary';
  return 'Reminder';
}

function buildCoreDescription(ev, stats, occDate, offset) {
  const dateStr = `${MONTH_SHORT[occDate.getMonth()]} ${occDate.getDate()}`;
  const typeLabel = getTypeLabel(ev.type);
  const prefix =
    offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : `In ${offset} days`;

  const monthsaryMilestone =
    ev.type === 'MONTHSARY' && stats.secondaryDetail?.includes('Monthsary')
      ? stats.secondaryDetail.split('•')[0].replace('Next:', '').trim()
      : null;

  if (ev.type === 'MONTHSARY' && monthsaryMilestone) {
    return `${prefix} (${dateStr}): ${ev.title} — ${monthsaryMilestone}!`;
  }
  if (ev.type === 'BIRTHDAY' || ev.type === 'ANNIVERSARY' || ev.type === 'MONTHSARY') {
    return `${prefix} (${dateStr}): ${ev.title} — ${stats.primaryHeadline || typeLabel}`;
  }
  return `${prefix} (${dateStr}): ${ev.title}`;
}

async function runSyncEventNotifications(
  seq,
  events = [],
  notificationsEnabled = true,
  acknowledgedAlerts = {}
) {
  try {
    configureNotifications();
    if (seq !== latestSyncSeq) return { scheduledCount: 0, immediateFired: 0, skipped: true };

    await Notifications.cancelAllScheduledNotificationsAsync();

    if (!notificationsEnabled || !Array.isArray(events) || events.length === 0) {
      return { scheduledCount: 0, immediateFired: 0 };
    }

    const perm = await ensureNotificationChannelAndPermission(true);
    if (!perm.granted) {
      return { scheduledCount: 0, immediateFired: 0, permissionDenied: true };
    }

    if (seq !== latestSyncSeq) return { scheduledCount: 0, immediateFired: 0, skipped: true };

    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const todayMidnightMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const MAX_SLOTS = Platform.OS === 'android' ? 80 : 48;

    const primaryTasks = [];
    const futureRepeatTasks = [];
    const hourlyNudgeTasks = [];
    let immediateFired = 0;

    // Sort soonest events first
    const sortedEvents = [...events]
      .filter((ev) => ev && ev.notifyLeadDays !== -1)
      .map((ev) => ({ ev, firstStats: computeEventStats(ev, now) }))
      .filter((x) => x.firstStats.nextDate)
      .sort((a, b) => (a.firstStats.daysUntil ?? 99999) - (b.firstStats.daysUntil ?? 99999));

    for (const { ev } of sortedEvents) {
      const leadDays = Number.isFinite(Number(ev.notifyLeadDays))
        ? Number(ev.notifyLeadDays)
        : 1;
      const { hour, minute } = parseNotifyTime(ev.notifyTime);
      const offsets = leadDays > 0 ? [leadDays, 0] : [0];
      const typeLabel = getTypeLabel(ev.type);
      const occurrences = getUpcomingOccurrences(ev, now);

      for (const { occDate, stats, isPrimaryOccurrence } of occurrences) {
        for (const offset of offsets) {
          const baseFire = new Date(
            occDate.getFullYear(),
            occDate.getMonth(),
            occDate.getDate() - offset,
            hour,
            minute,
            0
          );
          const fireKey = toLocalDateKey(baseFire);

          // Skip offsets whose alert day is strictly in the past (before today)
          if (fireKey < todayKey) continue;

          const ackKey = `${ev.id}|${fireKey}`;
          if (acknowledgedAlerts && acknowledgedAlerts[ackKey]) {
            continue;
          }

          const coreDesc = buildCoreDescription(ev, stats, occDate, offset);
          const fireMidnightMs = new Date(
            baseFire.getFullYear(),
            baseFire.getMonth(),
            baseFire.getDate()
          ).getTime();
          const daysFromNow = Math.round(
            (fireMidnightMs - todayMidnightMs) / (1000 * 60 * 60 * 24)
          );

          const endOfFireDay = new Date(
            baseFire.getFullYear(),
            baseFire.getMonth(),
            baseFire.getDate(),
            22,
            30,
            0
          );

          let hourlyStart = new Date(baseFire.getTime());

          if (fireKey === todayKey && baseFire.getTime() <= now.getTime() + 5000) {
            // Today's scheduled alert time already passed and isn't acknowledged:
            // fire one immediate alert now, and queue hourly nudges starting +1h.
            const dedupeKey = `${ev.id}|${offset}|${todayKey}`;
            if (!notifiedTodayKeys.has(dedupeKey)) {
              notifiedTodayKeys.add(dedupeKey);
              await Notifications.scheduleNotificationAsync({
                content: buildAlarmContent({
                  title: `${typeLabel}: ${ev.title}`,
                  body: `${coreDesc} (Tap to open app & stop hourly alarm)`,
                  data: { eventId: ev.id, ackKey, section: 'CALENDAR' }
                }),
                trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null
              });
              immediateFired++;
            }
            hourlyStart = new Date(now.getTime() + 60 * 60 * 1000);
          } else {
            // Primary scheduled alarm at the exact requested wall-clock time
            const task = {
              fireAt: baseFire,
              title: `${typeLabel}: ${ev.title}`,
              body: `${coreDesc} (Repeats hourly until tapped)`,
              data: { eventId: ev.id, ackKey, section: 'CALENDAR' }
            };
            if (isPrimaryOccurrence) {
              primaryTasks.push(task);
            } else {
              futureRepeatTasks.push(task);
            }
            hourlyStart = new Date(baseFire.getTime() + 60 * 60 * 1000);
          }

          // Queue hourly follow-up nudges (up to 6 hourly repeats until 10:30 PM)
          // for any upcoming alert within the next 45 days — works even if the user
          // never opens the app before the event day arrives!
          if (isPrimaryOccurrence && daysFromNow >= 0 && daysFromNow <= 45) {
            for (let h = 0; h < 6; h++) {
              const nudgeDate = new Date(hourlyStart.getTime() + h * 60 * 60 * 1000);
              if (nudgeDate.getTime() <= now.getTime() + 5000) continue;
              if (nudgeDate.getTime() > endOfFireDay.getTime()) break;

              hourlyNudgeTasks.push({
                fireAt: nudgeDate,
                title: `Hourly Reminder: ${ev.title}`,
                body: `${coreDesc} — Open SecondBrain & tap to stop alarm`,
                data: { eventId: ev.id, ackKey, section: 'CALENDAR' }
              });
            }
          }
        }
      }
    }

    // Sort each priority tier chronologically so soonest alarms always win slots
    const byTime = (a, b) => a.fireAt.getTime() - b.fireAt.getTime();
    primaryTasks.sort(byTime);
    futureRepeatTasks.sort(byTime);
    hourlyNudgeTasks.sort(byTime);

    // Combine in strict priority order:
    // 1. Primary alerts for every event's next occurrence
    // 2. Future repeating occurrences (next monthsaries / next year's milestones)
    // 3. Hourly escalation nudges for upcoming events
    const combined = [...primaryTasks, ...futureRepeatTasks, ...hourlyNudgeTasks];
    const seenSlotKeys = new Set();
    let scheduledCount = 0;

    for (const task of combined) {
      if (scheduledCount >= MAX_SLOTS) break;
      if (seq !== latestSyncSeq) return { scheduledCount, immediateFired, skipped: true };

      const dedupeSlot = `${task.data?.eventId}|${Math.floor(task.fireAt.getTime() / 60000)}`;
      if (seenSlotKeys.has(dedupeSlot)) continue;
      seenSlotKeys.add(dedupeSlot);

      await Notifications.scheduleNotificationAsync({
        content: buildAlarmContent({
          title: task.title,
          body: task.body,
          data: task.data
        }),
        trigger: buildDateTrigger(task.fireAt)
      });
      scheduledCount++;
    }

    return { scheduledCount, immediateFired };
  } catch (e) {
    return { scheduledCount: 0, immediateFired: 0, error: e?.message };
  }
}

export function syncEventNotifications(
  events = [],
  notificationsEnabled = true,
  acknowledgedAlerts = {}
) {
  const seq = ++latestSyncSeq;
  activeSyncChain = activeSyncChain
    .catch(() => {})
    .then(() =>
      runSyncEventNotifications(seq, events, notificationsEnabled, acknowledgedAlerts)
    );
  return activeSyncChain;
}
