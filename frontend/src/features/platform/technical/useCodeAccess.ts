import { useGitHubAccess } from '../review/GitHubAccess';
import useReviewOptions from '../review/useReviewOptions';
import useReviewRepositories from '../review/useReviewRepositories';

export default function useCodeAccess(productId: string, enabled: boolean, followRecent = false) {
  const repos = useReviewRepositories(productId, enabled);
  const options = useReviewOptions(productId, enabled, undefined, followRecent);
  const github =
    enabled && repos.data?.enabled
      ? repos.data.repositories.filter(r => r.provider === 'GITHUB')
      : [];
  const managed = !!repos.data?.githubSelfService && github.some(r => r.privateRepositoryId);
  const access = useGitHubAccess(productId, managed);
  const unavailable = managed && (access.isError || !access.data?.enabled);
  const usable = github.filter(
    r =>
      !r.privateRepositoryId ||
      !managed ||
      access.isLoading ||
      unavailable ||
      (!!access.data?.login &&
        !access.data.reconnect &&
        access.data.repositories.some(name => name.toLowerCase() === r.name.toLowerCase()))
  );
  const [first] = usable;
  const reconnect =
    enabled &&
    repos.data?.enabled &&
    !repos.isError &&
    !first &&
    (!options.data?.source || github.length > 0);
  const lostPrivate = managed && !access.isLoading && !unavailable && usable.length < github.length;

  return { repos, options, first, usable, managed, access, unavailable, reconnect, lostPrivate };
}
