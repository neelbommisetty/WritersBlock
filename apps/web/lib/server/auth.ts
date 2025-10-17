import { auth } from '@clerk/nextjs/server';

export type AuthContext = {
  readonly userId: string;
  readonly token: string;
};

const unauthenticatedError = (message: string) =>
  Object.assign(new Error(message), {
    status: 401,
    payload: {
      error: {
        code: 'UNAUTHENTICATED',
        message,
      },
    },
  });

const resolveJwtTemplate = () => {
  const template = process.env.CLERK_JWT_TEMPLATE_NAME?.trim();
  return template && template.length > 0 ? template : undefined;
};

export const requireAuthToken = async (): Promise<AuthContext> => {
  const { userId, getToken } = await auth();

  if (!userId) {
    throw unauthenticatedError('You must be signed in to access this resource.');
  }

  const template = resolveJwtTemplate();
  const token = template ? await getToken({ template }) : await getToken();

  if (!token) {
    throw unauthenticatedError('Unable to determine an active Clerk session.');
  }

  return { userId, token };
};
