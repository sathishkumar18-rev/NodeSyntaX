import os from 'node:os';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUptime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  if (mins > 0 || hours > 0 || days > 0) parts.push(`${mins}m`);
  parts.push(`${rem}s`);
  return parts.join(' ');
}

export interface SystemAppMetrics {
  running: boolean;
  deployedAt: string | null;
  flowCount: number;
  nodeCount: number;
  activeTimers: number;
  npmPackageCount: number;
  httpEndpointCount: number;
  mqttTopicCount: number;
  fileCount: number;
}

export interface SystemGlobalsSnapshot {
  rtc: {
    iso: string;
    date: string;
    time: string;
    localDate: string;
    localTime: string;
    timestamp: number;
    unix: number;
    year: number;
    month: number;
    day: number;
    dayOfWeek: number;
    weekday: string;
    hour: number;
    minute: number;
    second: number;
    ms: number;
    timezone: string;
    tzOffsetMinutes: number;
  };
  system: {
    hostname: string;
    platform: string;
    type: string;
    release: string;
    arch: string;
    uptimeSec: number;
    uptimeHuman: string;
    nodeVersion: string;
    pid: number;
    cwd: string;
    cpuCount: number;
    cpuModel: string;
    cpuSpeedMHz: number;
    loadAvg: { '1m': number; '5m': number; '15m': number };
    totalMemMB: number;
    freeMemMB: number;
    usedMemMB: number;
    memUsagePct: number;
    processMemMB: number;
    endianness: string;
    homeDir: string;
    tmpDir: string;
    user: string;
    networkInterfaces: Record<string, string[]>;
  };
  app: {
    name: string;
    running: boolean;
    deployedAt: string | null;
    flowCount: number;
    nodeCount: number;
    activeTimers: number;
    npmPackageCount: number;
    httpEndpointCount: number;
    mqttTopicCount: number;
    fileCount: number;
  };
}

/**
 * Returns live, non-sensitive RTC, host OS/hardware, and NodeSyntaX runtime
 * global variables. Secret environment variables are intentionally excluded.
 */
export function buildSystemGlobals(appMetrics: SystemAppMetrics): SystemGlobalsSnapshot {
  const now = new Date();
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timezone = 'UTC';
  }

  const cpus = (() => {
    try {
      return os.cpus();
    } catch {
      return [];
    }
  })();
  const load = (() => {
    try {
      return os.loadavg();
    } catch {
      return [0, 0, 0];
    }
  })();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const memPct = totalMem > 0 ? Number(((usedMem / totalMem) * 100).toFixed(1)) : 0;
  const sysUptime = os.uptime();

  let userName = 'unknown';
  try {
    userName = os.userInfo().username || 'unknown';
  } catch {
    userName = 'unknown';
  }

  const netMap: Record<string, string[]> = {};
  try {
    const rawIfaces = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(rawIfaces)) {
      if (!addrs) continue;
      const ips = addrs.map((a) => a.address).filter(Boolean);
      if (ips.length > 0) netMap[name] = ips;
    }
  } catch {
    // ignore interface lookup failure
  }

  const procRssMB = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));

  return {
    rtc: {
      iso: now.toISOString(),
      date: `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`,
      time: `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`,
      localDate: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
      localTime: `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`,
      timestamp: now.getTime(),
      unix: Math.floor(now.getTime() / 1000),
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      dayOfWeek: now.getDay(),
      weekday: WEEKDAYS[now.getDay()] || '',
      hour: now.getHours(),
      minute: now.getMinutes(),
      second: now.getSeconds(),
      ms: now.getMilliseconds(),
      timezone,
      tzOffsetMinutes: now.getTimezoneOffset(),
    },
    system: {
      hostname: os.hostname(),
      platform: os.platform(),
      type: os.type(),
      release: os.release(),
      arch: os.arch(),
      uptimeSec: Math.floor(sysUptime),
      uptimeHuman: formatUptime(sysUptime),
      nodeVersion: process.version,
      pid: process.pid,
      cwd: process.cwd(),
      cpuCount: cpus.length,
      cpuModel: cpus[0]?.model || 'unknown',
      cpuSpeedMHz: cpus[0]?.speed || 0,
      loadAvg: {
        '1m': Number((load[0] || 0).toFixed(2)),
        '5m': Number((load[1] || 0).toFixed(2)),
        '15m': Number((load[2] || 0).toFixed(2)),
      },
      totalMemMB: Math.round(totalMem / (1024 * 1024)),
      freeMemMB: Math.round(freeMem / (1024 * 1024)),
      usedMemMB: Math.round(usedMem / (1024 * 1024)),
      memUsagePct: memPct,
      processMemMB: procRssMB,
      endianness: os.endianness(),
      homeDir: os.homedir(),
      tmpDir: os.tmpdir(),
      user: userName,
      networkInterfaces: netMap,
    },
    app: {
      name: 'NodeSyntaX',
      ...appMetrics,
    },
  };
}
