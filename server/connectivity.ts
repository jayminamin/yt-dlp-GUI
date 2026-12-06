const CONNECTIVITY_PROBES = [
  { url: 'https://connectivitycheck.gstatic.com/generate_204', method: 'GET' },
  { url: 'https://1.1.1.1/cdn-cgi/trace', method: 'HEAD' },
  { url: 'https://www.apple.com/library/test/success.html', method: 'HEAD' },
] as const;

const CACHE_TTL_MS = 5000;
const PROBE_TIMEOUT_MS = 2500;

export interface ConnectivityStatus {
  online: boolean;
  checkedAt: number;
}

let cachedStatus: ConnectivityStatus | null = null;
let inflightCheck: Promise<ConnectivityStatus> | null = null;

async function probeEndpoint(url: string, method: 'GET' | 'HEAD'): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    void res.body?.cancel().catch(() => {});
    return res.status > 0 && res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkInternetConnectivity(
  force = false,
): Promise<ConnectivityStatus> {
  if (
    !force &&
    cachedStatus &&
    Date.now() - cachedStatus.checkedAt < CACHE_TTL_MS
  ) {
    return cachedStatus;
  }

  if (inflightCheck) {
    return inflightCheck;
  }

  inflightCheck = (async () => {
    try {
      const online = await Promise.any(
        CONNECTIVITY_PROBES.map(async (probe) => {
          const ok = await probeEndpoint(probe.url, probe.method);
          if (!ok) {
            throw new Error(`Probe failed for ${probe.url}`);
          }
          return true;
        }),
      );
      const result: ConnectivityStatus = { online, checkedAt: Date.now() };
      cachedStatus = result;
      return result;
    } catch {
      const result: ConnectivityStatus = { online: false, checkedAt: Date.now() };
      cachedStatus = result;
      return result;
    } finally {
      inflightCheck = null;
    }
  })();

  return inflightCheck;
}

export function isLikelyNetworkErrorText(rawOutput: string): boolean {
  const text = rawOutput.toLowerCase();
  return (
    text.includes('name resolution') ||
    text.includes('failed to resolve') ||
    text.includes('could not resolve host') ||
    text.includes('getaddrinfo') ||
    text.includes('nodename nor servname') ||
    text.includes('network is unreachable') ||
    text.includes('no route to host') ||
    text.includes('enetunreach') ||
    text.includes('eai_again') ||
    text.includes('enotfound') ||
    text.includes('connection timed out') ||
    text.includes('urlopen error')
  );
}
