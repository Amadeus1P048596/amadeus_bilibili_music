import { CandidateResolver } from "../../application/candidateResolver";
import { bilibiliBridge } from "./bridge";

export const bilibiliCandidateResolver = new CandidateResolver({
  async getVideoPages({ bvid }) {
    const context = await bilibiliBridge.getVideoContext({ bvid });
    return {
      bvid: context.video.bvid,
      pages: context.pages,
      ugcSeasonId: context.season?.id ?? null,
      seasonEpisodes: context.season?.sections.flatMap((section) => section.episodes.map((episode) => ({
        bvid: episode.bvid, aid: episode.aid, title: episode.title,
        uploaderName: episode.uploader.name, uploaderMid: episode.uploader.mid,
        coverUrl: episode.coverUrl, description: episode.description,
        publishedAt: episode.publishedAt,
        durationSeconds: episode.pages.reduce((sum, page) => sum + page.durationSeconds, 0),
        pages: episode.pages,
      }))) ?? [],
    };
  },
});
