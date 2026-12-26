/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  async redirects() {
    return ["/index.html", "/migrate.html"].map(source => ({
      source, destination: "/", permanent: false,
    }));
  },
};

module.exports = nextConfig;
