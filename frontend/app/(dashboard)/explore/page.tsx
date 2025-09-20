import dynamic from "next/dynamic";

const ExploreContent = dynamic(() => import("@/components/explore/explore-content"), {
  ssr: false
});

export default function ExplorePage() {
  return <ExploreContent />;
}
