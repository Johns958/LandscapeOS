import type { NextConfig } from "next";

const projectRoot = "C:\\Users\\johns\\OneDrive - T&J LANDSCAPE SERVICES, INC\\LandscapeOS-Office-Dashboard-clean";

const nextConfig: NextConfig = {
	turbopack: {
		root: projectRoot,
	},
};

export default nextConfig;
