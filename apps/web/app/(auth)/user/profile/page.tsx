'use client';

import { UserProfile } from '@clerk/nextjs';

const UserProfilePage = () => {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <UserProfile routing="path" path="/user/profile" />
    </main>
  );
};

export default UserProfilePage;
