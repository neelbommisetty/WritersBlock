import { NextResponse } from 'next/server';

type ProxyError = Error & {
  readonly status?: number;
  readonly payload?: unknown;
};

type ErrorShape = {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: unknown;
  };
};

export const proxySuccess = <T>(payload: T, status = 200) => NextResponse.json(payload, { status });

const isSerializableObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const proxyFailure = (error: unknown) => {
  const proxyError = error as ProxyError | undefined;
  const status = proxyError?.status ?? 500;

  if (isSerializableObject(proxyError?.payload)) {
    return NextResponse.json(proxyError?.payload, { status });
  }

  const defaultMessage = proxyError?.message ?? 'Request to backend API failed.';
  const response: ErrorShape = {
    error: {
      code: status >= 500 ? 'API_UPSTREAM_ERROR' : 'API_UPSTREAM_RESPONSE_ERROR',
      message: defaultMessage,
      details: proxyError?.payload,
    },
  };

  return NextResponse.json(response, { status });
};
