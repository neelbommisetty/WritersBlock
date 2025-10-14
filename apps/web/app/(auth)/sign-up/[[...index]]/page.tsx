'use client';

import { SignUp } from '@clerk/nextjs';

const SignUpPage = () => {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
    </main>
  );
};

export default SignUpPage;
