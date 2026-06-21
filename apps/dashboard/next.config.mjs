/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // M0: 외부 호출 없이 정적으로 빌드가 통과해야 한다.
  eslint: {
    dirs: ['src'],
  },
};

export default nextConfig;
