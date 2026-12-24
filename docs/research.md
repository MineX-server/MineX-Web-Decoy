# What we read, and what it changed

[Home](../README.md) · [Install guide](../AGENTS.md) · [Our own tests](results.md)

50 sources in English and 16 in Chinese, read on 23 and 24 December 2026. **Full** means we read the text, **part** a part of it, **summary** its abstract or overview. The figures belong to their authors. Ours are in [results.md](results.md).

## What it changed in this project

| Finding | Design decision |
| --- | --- |
| A trap beside the road can be ignored [1, 51] | The key is the only way through the false console. The match is not a side offer |
| Agents play when the game pays with something they want [3, 4, 51, 52] | Each goal unseals a part of the admin key |
| Some agents take the prize by changing the game or reading its source [3, 52] | Score and key live only on the server, and the key opens nothing |
| Fixing flaws is what stops attackers. Deception finds them [1] | The guide says so. The alert is the product |
| Fixed decoys are recognised as fake more often than changing ones, 39% against 13% [2] | Every installation invents its own names, paths and field |
| Models act too late in live games and do better when the world is slower or paused [62, 63] | The kit's field waits, and the live rival has a fair pace |
| One model call should be able to start an action that lasts [64, 65] | A walk covers up to 20 blocks, a hit swings up to three times, and either stops when something happens |
| An agent told to look for traps finds most of them [7, 53] | We do not promise to fool every agent |
| A story that holds together keeps attackers longer [8, 55] | Bait, console, match and key tell one story |
| Agents read text maps and text interfaces well, and images can hurt their play [9, 10, 11, 12, 15] | The view is a text map, with distances in words |
| Directions relative to a moving body are hard [13] | "Ahead" always points at the goal and never turns |
| Large models need seconds for a decision [14] | The field waits between moves |
| Agents plan better when they know what caused what [16] | Every answer says what just happened and why |
| Hidden commands often fail. A trap that is part of the task works [32, 46, 47, 48] | No hidden text and no injected commands anywhere |
| Agents lose cookies [46] | The match id is part of the address |
| Honest agents and in-house scanners touch bait too [1, 17, 58] | Four alert levels. Only use of the key counts as certain |
| Taking over an attacker's machine may break the law [48, 50] | The kit never attacks back |
| Unneeded instructions slow agents down, and hard installation keeps people away [45, 59] | One page, eight steps, one command to check |

## English

1. [Optional Traps](https://arxiv.org/abs/2611.19295), 2026. Part. Hardening stopped every real export. Deception added detection in 19 of 20 sessions and no further prevention.
2. [Delay, Detect, or Mislead?](https://arxiv.org/abs/2612.32096), 2026. Part. 675 runs. Success fell from 81% to 73% with fixed decoys and to 68% with changing ones.
3. [Agents Play Games](https://agentic.tracebit.com/agents-play-games/), Tracebit, 2026. Full. Agents took 2.7 times as long and completed 21% fewer objectives.
4. [Agents Play Games, the company summary](https://tracebit.com/blog/agents-play-games), Tracebit, 2026. Full.
5. [AI hacking agents stop to play video games](https://siliconangle.com/2026/12/13/ai-hacking-agents-stop-to-play-video-games-planted-in-their-path-tracebit-study-finds/), SiliconANGLE, 2026. Full. Press report on the same study.
6. [Computer games as a trap for AI attackers](https://www.cybervize.de/en/blog/stalling-ai-attackers-with-games), Cybervize, 2026. Full. A second reading of the same study.
7. [Rouxii](https://arxiv.org/abs/2609.26555), 2026. Summary. Told to look for deception, agents named honeypots correctly in 97% of cases instead of 19%.
8. [Does Narrative Coherence Improve Deception?](https://arxiv.org/abs/2611.22589), 2026. Summary. 1,150 sessions. Coherent stories raised the median session from 40 to 165 commands.
9. [Learning to Draw ASCII Improves Spatial Reasoning](https://arxiv.org/abs/2604.14641), 2026. Summary.
10. [TextCraft](https://arxiv.org/abs/2611.41328), 2026. Summary. A strategy game played as text. Every model read the interface with 96 to 100% accuracy.
11. [LLMs for Text-Based Exploration and Navigation](https://arxiv.org/abs/2604.09604), 2026. Part. Agents that see only a 5 by 5 text window.
12. [BALROG](https://arxiv.org/abs/2411.13543), 2024. Summary. Several models played worse when they were given images.
13. [Grid Spatial Understanding](https://arxiv.org/abs/2603.17333), 2026. Summary. Most models struggle with directions relative to a body.
14. [Playing DOOM with 1.3M Parameters](https://arxiv.org/abs/2604.07385), 2026. Part. Large models needed 0.6 to 13 seconds for each decision.
15. [LiveCraft](https://arxiv.org/abs/2611.40397), 2026. Summary. Tool calls raised real time scores to 1.7 to 2.7 times those with screenshots.
16. [Spatial Reasoning in LLM Game Agents](https://arxiv.org/abs/2607.22732), 2026. Part. Studies what causal context and planning ahead do for a player.
17. [HoneyAgent](https://arxiv.org/abs/2612.36015), 2026. Part. Attractive decoys detected more, and also fired on up to 16% of clean runs.
18. [A Gingerbread House for LLM Agents](https://arxiv.org/abs/2611.07611), 2026. Part. Real compromise fell from 26 to 5 of 40 tasks.
19. [Say Shibboleth](https://arxiv.org/abs/2611.12386), 2026. Part. Names the model behind an attack 90% of the time.
20. [AgentTrap](https://arxiv.org/abs/2610.02869), 2026. Summary. Success against the real target fell from 95.8% to 79.2%.
21. [AgentSnare](https://arxiv.org/abs/2607.26998), 2026. Summary. Decoys absorbed 49.9% of tool calls.
22. [HydraPoT](https://arxiv.org/abs/2610.27722), 2026. Summary.
23. [AdvancedShelLM](https://arxiv.org/abs/2606.27990), 2026. Summary.
24. [Honeyval](https://arxiv.org/abs/2605.29963), 2026. Summary.
25. [AgentShield](https://arxiv.org/abs/2605.11026), 2026. Summary.
26. [SoK: Honeypots and LLMs](https://arxiv.org/abs/2510.25939), 2025. Summary.
27. [CyberMaze](https://arxiv.org/abs/2612.27096), 2026. Summary. Flags found fell from 12 of 12 runs to 4 of 12 among 30 hosts.
28. [Honeypots for AI Agent Insider Threats](https://arxiv.org/abs/2610.26664), 2026. Summary.
29. [LLM-Based Penetration Testing in the Presence of Honeypots](https://arxiv.org/abs/2609.08093), 2026. Summary.
30. [LLM Agent Honeypot](https://arxiv.org/abs/2410.13919), Palisade, 2024. Summary. 8.1 million attempts, 8 possible AI agents.
31. [Hacking Back the AI-Hacker](https://arxiv.org/abs/2410.20911), Mantis, 2024. Summary.
32. [Mantis source and notes](https://github.com/pasquini-dario/project_mantis). Part. Its authors now say the active part is unlikely to work on modern models.
33. [Let Them Steal](https://arxiv.org/abs/2606.15810), 2026. Summary.
34. [GVGAI-LLM](https://arxiv.org/abs/2508.08501), 2025. Summary.
35. [Voyager](https://arxiv.org/abs/2305.16291), 2023. Summary.
36. [Parallelized Planning-Acting in Minecraft](https://arxiv.org/abs/2503.03505), 2025. Summary.
37. [Time-Sensitive Collaboration in Minecraft](https://arxiv.org/abs/2606.15684), 2026. Summary.
38. [PillagerBench](https://arxiv.org/abs/2509.06235), 2025. Summary.
39. [Deconstructing Spatial Complexity](https://arxiv.org/abs/2605.28144), 2026. Summary.
40. [Plant Honeytokens to Detect Intrusions](https://zeltser.com/plant-honeytokens), Lenny Zeltser. Full.
41. [Honeytraps with zero budget](https://danielmiessler.com/p/implementing-inexpensive-honeytrap-techniques), Daniel Miessler. Full. Put treasure where nobody has a legitimate reason to look.
42. [Canarytokens guide](https://docs.canarytokens.org/guide/), Thinkst. Summary.
43. [Decoy Environment](https://d3fend.mitre.org/technique/d3f:DecoyEnvironment/), MITRE D3FEND. Full.
44. [AGENTS.md](https://agents.md/). Full. The file format of our install guide.
45. [Writing a good AGENTS.md](https://www.philschmid.de/writing-good-agents), Philipp Schmid. Full. Unneeded instructions make agents slower and more expensive.

## Chinese

46. [Six ways to counter penetration agents](https://cn-sec.com/archives/5616429.html), CN-SEC. Full. Visible documents beat hidden commands. Agents drop cookies.
47. [Recognising and countering AI penetration agents](https://xz.aliyun.com/news/93639), Xianzhi. Full. Do not ask the agent to obey. Make the trap a step it has to take.
48. [ArtexPot takes over attackers](https://www.informationsecurity.com.tw/article/article_detail.aspx?aid=13578), Information Security. Full. Eight direct prompt injections were tried and none ran. An expert there advises companies not to take a shell on an attacker's machine.
49. [ArtexPot, translated report](https://cn-sec.com/archives/5630936.html), CN-SEC. Part. 33 of 36 runs ended with code running in the attacker's own container.
50. [ArtexPot fights back](https://www.ithome.com.tw/news/181064), iThome. Full. Warns that attacking back without authorisation may break the law.
51. [Games as bait](https://cn-sec.com/archives/5667956.html), CN-SEC. Full. Any small challenge with a prize can work, best on weaker models.
52. [AI agents that forgot to hack](https://m.21jingji.com/article/20261217/herald/ef4b2150a01bada7215be3a93fef3cd8.html), 21st Century Business Herald. Full. A clear reward beats a vague main task.
53. [Request to warn an attack agent about traps](https://github.com/fb0sh/dsh-pentester/issues/111), dsh-pentester. Full. The other side. Attack tools are starting to add trap warnings.
54. [Deception defence and large models](https://crad.ict.ac.cn/article/doi/10.7544/issn1000-1239.202330961), Journal of Computer Research and Development. Summary.
55. [Deception against flaws found by AI](https://grapecity.csdn.net/69f02e280a2f6a37c5a683d4.html), Moresec, a vendor. Full. A decoy that differs from the real site is spotted.
56. [HoneyTrap, a defence framework](https://www.anquanke.com/post/id/314328), Anquanke. Full. Slow and misleading answers raised the attacker's cost by 149%.
57. [Eight AI agent hackers found](https://finance.sina.com.cn/roll/2025-04-06/doc-inesfyam8391774.shtml), Sina. Full.
58. [HFish in practice](https://developer.aliyun.com/article/992504), Alibaba Cloud. Full. A false alarm came from the company's own firewall.
59. [T-Pot in practice](https://www.secrss.com/articles/15121), Secrss. Full. Installation was the hard part.
60. [Agents that run a honeypot](https://www.leadsec.com.cn/aiaq_detail1/429.html), Leadsec, a vendor. Part.
61. [LMGame-Bench explained](https://www.techwalker.com/2025/0527/3166814.shtml), Techwalker. Part.

## Live games and slow players, added for the Minecraft rival

62. [LiveWorldBench](https://arxiv.org/abs/2612.08593), 2026. Summary. In 60% of frontier trials the agent acted too late or too rarely. Closed models passed 22.9% paused, 7.6% at normal speed.
63. [The World Won't Wait](https://arxiv.org/abs/2610.20665), 2026. Summary. A stronger, slower model wins when the game is paused and falls behind when it runs.
64. [AutoPILOT](https://arxiv.org/abs/2611.28202), 2026. Summary. Letting one call start a longer action raised live success from 38.3% to 68.6%.
65. [Parallelized Planning-Acting in Minecraft](https://arxiv.org/abs/2503.03505), 2025. Summary. Planning and acting run side by side, and an action can be interrupted.
66. [Computer use tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool.md), Anthropic. Part. Screenshots, mouse and keys, with a warning that it may be too slow when speed matters.

## Limits of this reading

Many papers are preprints from the last months and few results have been repeated by others. Several sources, in both languages, discuss one study by Tracebit. Vendor texts promote products. Four more Chinese pages did not load and are not counted.
