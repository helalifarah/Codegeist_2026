/** Dev-server stand-in. The production build keeps the real @forge/bridge. */

export const view = {
  theme: {
    enable: () => Promise.resolve(),
  },
  getContext: () => Promise.reject(new Error('Open this page inside Jira.')),
};

export const router = {
  navigate: (_url: string) => Promise.resolve(),
};

export function invoke(): Promise<never> {
  return Promise.reject(new Error('Open this page inside Jira.'));
}
