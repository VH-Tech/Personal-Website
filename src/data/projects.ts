export interface Project {
	title: string;
	year: string;
	description: string;
	/** Link to a write-up on this site. */
	post?: string;
	/** External site for the project. */
	url?: string;
}

// Newest first.
export const projects: Project[] = [
	{
		title: 'System-1 model from Sphota',
		year: '2026',
		description:
			'Sphota-240M, a non-causal language model, adapted to make fast, typed decisions instead of generating text. It answers within a single frame of a real-time game, even on a CPU.',
		post: '/blog/sphota-system-one/',
		url: 'https://mannas.ai/sphota',
	},
	{
		title: 'Lender matchmaking at CapMatch',
		year: '2026',
		description:
			'An unsupervised model that ranks commercial real estate lenders for an incoming deal, using Item2Vec embeddings and per-lender Gaussian mixtures learned from 10 years of transactions.',
		post: '/blog/item2vec-gmm-lender-matching/',
		url: 'https://capmatch.com',
	},
	{
		title: 'Syncubator',
		year: '2023',
		description:
			'A portable neonatal incubator for places without access to neonatal care, built from a design practicum at IIT Mandi. I co-founded it and have since left.',
		post: '/blog/syncubator/',
		url: 'https://syncubator.in',
	},
];
