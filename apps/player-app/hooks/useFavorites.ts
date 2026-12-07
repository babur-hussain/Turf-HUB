import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import {
  useAuth,
  useQuery,
  useMutation,
  useQueryClient,
  mobileApi,
  haptic,
} from '@turfhub/mobile-core';

export interface FavoritesResponse {
  favoriteVenueIds: string[];
  items: any[];
}

export function useFavorites() {
  const { isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const queryKey = ['player-favorites', user?.uid];

  const { data, isLoading, refetch } = useQuery({
    queryKey,
    queryFn: async () => mobileApi.get<FavoritesResponse>('/me/favorites'),
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const favoriteSet = useMemo(
    () => new Set<string>(data?.favoriteVenueIds || []),
    [data?.favoriteVenueIds],
  );

  const toggleMutation = useMutation({
    mutationFn: async ({ venueId, isFav }: { venueId: string; isFav: boolean }) => {
      if (isFav) {
        return mobileApi.delete<{ favoriteVenueIds: string[]; favorited: boolean }>(
          `/me/favorites/${venueId}`,
        );
      }
      return mobileApi.post<{ favoriteVenueIds: string[]; favorited: boolean }>(
        `/me/favorites/${venueId}`,
      );
    },
    onMutate: async ({ venueId, isFav }) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<FavoritesResponse>(queryKey);
      const prevIds = prev?.favoriteVenueIds || [];
      const nextIds = isFav
        ? prevIds.filter(id => id !== venueId)
        : prevIds.includes(venueId)
          ? prevIds
          : [...prevIds, venueId];

      queryClient.setQueryData<FavoritesResponse>(queryKey, {
        favoriteVenueIds: nextIds,
        items: isFav
          ? (prev?.items || []).filter(v => (v.id || v._id) !== venueId)
          : prev?.items || [],
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(queryKey, ctx.prev);
      }
      haptic.error();
    },
    onSuccess: () => {
      haptic.success();
      queryClient.invalidateQueries({ queryKey: ['player-favorites'] });
    },
  });

  const isFavorite = useCallback(
    (venueId?: string) => Boolean(venueId && favoriteSet.has(String(venueId))),
    [favoriteSet],
  );

  const toggleFavorite = useCallback(
    (venueId?: string) => {
      if (!venueId) return;
      if (!isAuthenticated) {
        haptic.selection();
        Alert.alert('Sign In Required', 'Sign in to save your favorite turfs for quick booking.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In', onPress: () => router.push('/(auth)/login') },
        ]);
        return;
      }
      haptic.selection();
      toggleMutation.mutate({ venueId: String(venueId), isFav: favoriteSet.has(String(venueId)) });
    },
    [favoriteSet, isAuthenticated, router, toggleMutation],
  );

  return {
    favoriteVenueIds: data?.favoriteVenueIds || [],
    favoriteVenues: data?.items || [],
    isLoading,
    refetch,
    isFavorite,
    toggleFavorite,
    isUpdating: toggleMutation.isPending,
  };
}
