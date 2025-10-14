'use client';

import { SignIn } from '@clerk/nextjs';

const SignInPage = () => {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
    </main>
  );
};

export default SignInPage;
