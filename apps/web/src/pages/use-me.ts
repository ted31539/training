import type { Identity } from '@coach/shared';
import { useQuery } from '@tanstack/react-query';
import { fetchMe, meQueryKey } from '../app-services.ts';

/** 目前身分的 `/me`；同一個 session 內不會變，所以只取一次。 */
export const useMe = (identity: Identity) =>
  useQuery({ queryKey: meQueryKey(identity), queryFn: fetchMe, staleTime: Infinity }).data;
