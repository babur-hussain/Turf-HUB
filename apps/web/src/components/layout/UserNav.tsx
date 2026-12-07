'use client';

import * as React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-context';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { Bell, Calendar, User as UserIcon, LayoutDashboard, Shield, LogOut } from 'lucide-react';

export function UserNav() {
  const { user, profile, signOut, isLoading } = useAuth();

  if (isLoading) {
    return <div className="h-8 w-8 rounded-full bg-muted animate-pulse" />;
  }

  if (!user) {
    return (
      <Button asChild size="sm" className="font-semibold min-h-[36px]">
        <Link href="/login">Sign In</Link>
      </Button>
    );
  }

  const initials = (profile?.displayName || user.phoneNumber || user.email || 'U')
    .slice(0, 2)
    .toUpperCase();

  const isOwner = profile?.roles?.includes('OWNER') || profile?.roles?.includes('STAFF');
  const isAdmin = profile?.roles?.includes('ADMIN') || profile?.roles?.includes('SUPER_ADMIN');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="relative h-9 w-9 rounded-full p-0"
          aria-label="User menu"
        >
          <Avatar className="h-9 w-9">
            <AvatarImage src={user.photoURL || undefined} alt={profile?.displayName || 'User'} />
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" forceMount>
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-semibold leading-none text-foreground">
              {profile?.displayName || 'Sports Player'}
            </p>
            <p className="text-xs leading-none text-muted-foreground">
              {user.phoneNumber || user.email}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuItem asChild>
          <Link href="/me/bookings" className="cursor-pointer gap-2">
            <Calendar className="h-4 w-4" />
            <span>My Bookings</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/me/notifications" className="cursor-pointer gap-2">
            <Bell className="h-4 w-4" />
            <span>Notifications</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild>
          <Link href="/me/settings" className="cursor-pointer gap-2">
            <UserIcon className="h-4 w-4" />
            <span>Account Settings</span>
          </Link>
        </DropdownMenuItem>

        {isOwner && (
          <DropdownMenuItem asChild>
            <Link href="/owner" className="cursor-pointer gap-2 text-primary">
              <LayoutDashboard className="h-4 w-4" />
              <span>Owner Dashboard</span>
            </Link>
          </DropdownMenuItem>
        )}

        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin" className="cursor-pointer gap-2 text-primary font-medium">
              <Shield className="h-4 w-4" />
              <span>Admin Panel</span>
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => signOut()}
          className="cursor-pointer text-destructive focus:text-destructive gap-2"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
