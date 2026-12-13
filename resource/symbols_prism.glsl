 #define Rot(a) mat2(cos(a),-sin(a),sin(a),cos(a))
#define antialiasing(n) n/min(iResolution.y,iResolution.x)
#define S(d,b) smoothstep(antialiasing(1.5),-antialiasing(1.5),d - b)
#define B(p,s) max(abs(p).x-s.x,abs(p).y-s.y)
#define BASE_FONT_SIZE 0.0714

// ---- tweakables ----
#define SYMBOL_RATIO    0.45    // fraction of cells that show programming symbols
#define SYM_SPEED       1.0     // symbol morphs per second
#define GLITCH_RATE     6.0     // glitch slots per second
#define GLITCH_CHANCE   0.22    // fraction of slots that glitch
#define GLITCH_POWER    1.0     // 0 = no bursts
#define IDLE_DISPERSION 0.0006  // constant prism fringe, 0 = none

// Outlines of JetBrains Mono ExtraBold 2.242 (SIL OFL 1.1), ligatures shaped, curves flattened.
// Order: ! @ # $ % ^ & * += -= == != /= <= >= => -> {} [] () </> // && || :: ++ ?? |> ~ ;
#define SYM_COUNT 30
const int symStart[31] = int[31](
    0, 2, 4, 6, 9, 14, 15, 17, 18, 21, 24, 26, 27, 28, 30, 32,
    33, 34, 36, 38, 40, 41, 43, 47, 49, 53, 54, 58, 60, 61, 63);
const int conEnd[63] = int[63](
    6, 24, 110, 130, 158, 162, 229, 238, 247, 273, 277, 295, 321, 339, 352, 413,
    427, 497, 509, 513, 517, 521, 525, 529, 533, 537, 557, 569, 585, 589, 604, 608,
    627, 640, 699, 758, 766, 774, 807, 840, 870, 874, 878, 939, 996, 1010, 1024, 1028,
    1032, 1056, 1080, 1104, 1128, 1148, 1185, 1203, 1240, 1258, 1264, 1273, 1315, 1341, 1345);
const vec2 symHalf[30] = vec2[30](
    vec2(0.0880,0.3594), vec2(0.2416,0.4000), vec2(0.2592,0.3570), vec2(0.2004,0.4000),
    vec2(0.3081,0.3619), vec2(0.2347,0.1907), vec2(0.2670,0.3668), vec2(0.2670,0.2582),
    vec2(0.4000,0.1803), vec2(0.4000,0.1592), vec2(0.4000,0.1500), vec2(0.4000,0.2558),
    vec2(0.4000,0.3723), vec2(0.2983,0.3815), vec2(0.2983,0.3815), vec2(0.4000,0.2248),
    vec2(0.4000,0.2248), vec2(0.4000,0.3518), vec2(0.3660,0.4000), vec2(0.3708,0.4000),
    vec2(0.4000,0.2507), vec2(0.4000,0.3958), vec2(0.4000,0.2814), vec2(0.2681,0.4000),
    vec2(0.3130,0.2788), vec2(0.4000,0.1959), vec2(0.4000,0.3231), vec2(0.3473,0.4000),
    vec2(0.2543,0.1247), vec2(0.1272,0.3521));
const uint symPts[1345] = uint[1345](
    0x629471FAu, 0xB6756C38u, 0xDC046C38u, 0xDC0493C7u, 0xB67593C7u, 0x62948E05u, 0x23FB7C3Eu, 0x25347493u,
    0x28DD6E99u, 0x2E776ABFu, 0x35826977u, 0x3CB56ABFu, 0x42476E99u, 0x45D97493u, 0x47097C3Eu, 0x470983C1u,
    0x45D98B6Cu, 0x42479166u, 0x3CB59540u, 0x35829688u, 0x2E4F9540u, 0x28BD9166u, 0x252C8B5Cu, 0x23FB8381u,
    0x19998503u, 0x1A7777D7u, 0x1D116BF4u, 0x2166615Bu, 0x27585828u, 0x2EC55078u, 0x37AF4A4Bu, 0x41F645C6u,
    0x4D794310u, 0x5A3A4228u, 0xA5C54228u, 0xB2864306u, 0xBE0945A0u, 0xC85049F5u, 0xD13A4FE6u, 0xD8A75754u,
    0xDE99603Eu, 0xE2EE6A85u, 0xE5887608u, 0xE66682C9u, 0xE5A18E88u, 0xE353991Eu, 0xDF7DA28Au, 0xDA4DAAB0u,
    0xD3F3B172u, 0xCC6FB6D2u, 0xC3FBBAB8u, 0xBACEBD0Fu, 0xB0EABDD7u, 0x4FF9BDD7u, 0x4FF9A3C4u, 0x60B0A3C4u,
    0x60B0A2E0u, 0x5B67A1A3u, 0x56D59F1Cu, 0x52FC9B4Cu, 0x50139678u, 0x4E5490E6u, 0x4DBF8A95u, 0x4ED3823Du,
    0x520E7B55u, 0x577175DCu, 0x5EC271E6u, 0x67C86F85u, 0x72846EBAu, 0x8B076EBAu, 0x95C36F85u, 0x9ECA71E6u,
    0xA61B75DCu, 0xAB7E7B55u, 0xAEB9823Du, 0xAFCD8A95u, 0xAF3B9105u, 0xAD8596ABu, 0xAAAC9B85u, 0xA6DC9F55u,
    0xA241A1DCu, 0x9CDBA319u, 0x9CDBA38Bu, 0xAE04A319u, 0xB0EAA319u, 0xB9D4A222u, 0xC1419F3Cu, 0xC7339A68u,
    0xCB8893BFu, 0xCE228B5Au, 0xCEFF8139u, 0xCE547935u, 0xCC537219u, 0xC8FB6BE5u, 0xC44D6698u, 0xBE62625Au,
    0xB7525F53u, 0xAF1E5D81u, 0xA5C55CE6u, 0x5A3A5CE6u, 0x51185D8Cu, 0x49185F7Du, 0x423862BAu, 0x3C7A6743u,
    0x37F16D02u, 0x34B473E1u, 0x32C37BE2u, 0x321D8503u, 0x321D949Du, 0x1999949Du, 0x60B095BAu, 0x61B19BDBu,
    0x64B39FFAu, 0x6804A1B6u, 0x6C9FA2C0u, 0x7284A319u, 0x8B07A319u, 0x928DA23Cu, 0x982D9FA4u, 0x9BB09B70u,
    0x9CDB95BAu, 0x9BB09004u, 0x982D8BCFu, 0x928D8938u, 0x8B07885Bu, 0x7284885Bu, 0x6CBC88BDu, 0x682A89E4u,
    0x64D08BCFu, 0x61B89004u, 0x249C4729u, 0x506D4EACu, 0x506D3DA5u, 0x69773DA5u, 0x697752EEu, 0x96885A31u,
    0x96884669u, 0xAF924669u, 0xAF925E72u, 0xDB636635u, 0xDB637F3Fu, 0xAF92777Cu, 0xAF929809u, 0xDB639FCCu,
    0xDB63B8D6u, 0xAF92B113u, 0xAF92C25Au, 0x9688C25Au, 0x9688ACD1u, 0x6977A58Eu, 0x6977B996u, 0x506DB996u,
    0x506DA14Du, 0x249C99CAu, 0x249C80C0u, 0x506D8843u, 0x506D67B6u, 0x249C6033u, 0x69776BF8u, 0x69778C84u,
    0x968893C7u, 0x9688733Au, 0x199978B3u, 0x345D78B3u, 0x35C96F16u, 0x386C6686u, 0x3C465F04u, 0x4158588Fu,
    0x476D535Fu, 0x4E524FAAu, 0x56064D70u, 0x5E8B4CB3u, 0x5E8B6B1Du, 0x59456C06u, 0x54CF6EC3u, 0x515C7312u,
    0x4F2178B3u, 0x729E78B3u, 0x73397678u, 0x770B6AD5u, 0x7C8D6111u, 0x83C0592Bu, 0x8A1E5499u, 0x91285156u,
    0x98DE4F61u, 0xA1414EBAu, 0xA9DB4F6Eu, 0xB1A0518Au, 0xB88F550Eu, 0xBEA759FBu, 0xC3B9601Eu, 0xC7936749u,
    0xCA366F7Bu, 0xCBA278B3u, 0xE66678B3u, 0xE66685E1u, 0xCBD585E1u, 0xCA6F8F4Bu, 0xC7DB97ACu, 0xC4199F02u,
    0xBF29A54Fu, 0xB939AA5Du, 0xB276ADFAu, 0xAAE1B025u, 0xA278B0DEu, 0xA2789273u, 0xA7CB91AAu, 0xAC008F4Fu,
    0xAF178B61u, 0xB11185E1u, 0x8ECD85E1u, 0x8D958B5Au, 0x8AE79497u, 0x87539CA4u, 0x82D8A37Fu, 0x7D77A929u,
    0x773CAD99u, 0x7035B0C4u, 0x6862B2AAu, 0x5FC2B34Cu, 0x56F3B288u, 0x4EFBB03Bu, 0x47D8AC66u, 0x418CA708u,
    0x3C4CA05Cu, 0x3852989Cu, 0x359B8FC8u, 0x342A85E1u, 0x199985E1u, 0xA2786D24u, 0x9CE16DDDu, 0x98487008u,
    0x94AB73A4u, 0x920B78B3u, 0xB11178B3u, 0xAF1773A4u, 0xAC007008u, 0xA7CB6DDDu, 0x4EBA85E1u, 0x50808C31u,
    0x53CB90EEu, 0x587593E5u, 0x5E5794E2u, 0x643893E5u, 0x694A90EEu, 0x6D3E8C31u, 0x6FC785E1u, 0x88C35CF2u,
    0x89C352F8u, 0x8CC54A15u, 0x91C74247u, 0x98893C3Au, 0xA0CC3899u, 0xAA903763u, 0xBAD73763u, 0xC49B3899u,
    0xCCDE3C3Au, 0xD3A04247u, 0xD8A24A15u, 0xDBA452F8u, 0xDCA45CF2u, 0xDBA466EBu, 0xD8A26FCEu, 0xD3A0779Cu,
    0xCCDE7DA9u, 0xC49B814Bu, 0xBAD78280u, 0xAA908280u, 0xA0CC814Bu, 0x98897DA9u, 0x91C7779Cu, 0x8CC56FCEu,
    0x89C366EBu, 0x249C3120u, 0xDB63B555u, 0xDB63CEDFu, 0x249C4AAAu, 0x9D8B5CF2u, 0x9E5B6288u, 0xA0CC6685u,
    0xA4DE68EAu, 0xAA9069B7u, 0xBAD769B7u, 0xC08968EAu, 0xC49B6685u, 0xC70B6288u, 0xC7DC5CF2u, 0xC70B575Bu,
    0xC49B535Eu, 0xC08950F9u, 0xBAD7502Du, 0xAA90502Du, 0xA4DE50F9u, 0xA0CC535Eu, 0x9E5B575Bu, 0x235BA30Du,
    0x246398D4u, 0x27798FDBu, 0x2C9F8823u, 0x33778239u, 0x3BA57EADu, 0x45287D7Fu, 0x556F7D7Fu, 0x5EF27EADu,
    0x67208239u, 0x6DF88823u, 0x731E8FDBu, 0x763598D4u, 0x773CA30Du, 0x7635AD47u, 0x731EB640u, 0x6DF8BDF8u,
    0x6720C3E1u, 0x5EF2C76Du, 0x556FC89Cu, 0x4528C89Cu, 0x3BA5C76Du, 0x3377C3E1u, 0x2C9FBDF8u, 0x2779B640u,
    0x2463AD47u, 0x3863A30Du, 0x3930A8A4u, 0x3B95ACA1u, 0x3F92AF06u, 0x4528AFD2u, 0x556FAFD2u, 0x5B21AF06u,
    0x5F33ACA1u, 0x61A4A8A4u, 0x6274A30Du, 0x61A49D77u, 0x5F33997Au, 0x5B219715u, 0x556F9648u, 0x45289648u,
    0x3F929715u, 0x3B95997Au, 0x39309D77u, 0x4F2C43E8u, 0xB0D36DF8u, 0xB0D39287u, 0x4F2CBC17u, 0x4F2C9889u,
    0x83C18542u, 0x8E658200u, 0x92AF80F0u, 0x95C88040u, 0x92AF7FB7u, 0x8E657E9Fu, 0x83C17B3Eu, 0x4F2C6736u,
    0x221B6DF8u, 0x22F362A2u, 0x257C58A8u, 0x29B6500Bu, 0x2FA048CAu, 0x370F4309u, 0x3FD63EEEu, 0x49F63C77u,
    0x556F3BA5u, 0x66F63BA5u, 0x70EF3C5Eu, 0x79D23E89u, 0x81A04227u, 0x882D471Bu, 0x8D4F4D48u, 0x910654AEu,
    0x994950A5u, 0xA18D4D8Cu, 0xA9D04B93u, 0xB2134AEBu, 0xBA654B9Du, 0xC1FD4DB3u, 0xC8DC512Du, 0xCEE955E8u,
    0xD40B5BBFu, 0xD84262B4u, 0xDB636AA2u, 0xDD447365u, 0xDDE47CFEu, 0xDD3A86E6u, 0xDB398FE9u, 0xD7E29809u,
    0xD35D9F25u, 0xCDD0A51Cu, 0xC73CA9F0u, 0xBFBCAD7Cu, 0xB76EAF9Du, 0xAE52B053u, 0xAE528E85u, 0xB5858D55u,
    0xBB1789C3u, 0xBEA88431u, 0xBFD97CFEu, 0xBEA875F4u, 0xBB177059u, 0xB5856CB0u, 0xAE526B77u, 0xA8076C58u,
    0xA12D6EF9u, 0x99C2730Au, 0x91C7783Cu, 0x68769508u, 0x7EBF9FCCu, 0x7EBFC2DAu, 0x4B6BA950u, 0x249CC45Au,
    0x249CA08Cu, 0x31619789u, 0x2AB28EA5u, 0x25EC84C1u, 0x230F79DDu, 0x4026717Au, 0x414A792Fu, 0x44B67FF1u,
    0x4A6A85C2u, 0x787D6535u, 0x74346197u, 0x6E5C5F6Cu, 0x66F65EB2u, 0x556F5EB2u, 0x4F1E5F44u, 0x49DC60FAu,
    0x45A963D4u, 0x429967A1u, 0x40C36C2Du, 0x3DE56635u, 0x506D4BABu, 0x5BB1536Eu, 0x61A45830u, 0x67765DF2u,
    0x721A6A97u, 0x76847081u, 0x79FD757Bu, 0x7AFE74FBu, 0x7B166ED9u, 0x7B5E6776u, 0x7CFE572Fu, 0x7E7F4F5Cu,
    0x8080486Au, 0x85423BA5u, 0xA3CE46A9u, 0x9F0C53AEu, 0x9C3B5A51u, 0x98496133u, 0x8EE56E99u, 0x8A4C7473u,
    0x8642793Du, 0x87427A7Du, 0x8D257885u, 0x9447761Cu, 0xA48E719Au, 0xACC17031u, 0xB4546FB9u, 0xC21A6FB9u,
    0xC21A9046u, 0xB4549046u, 0xACC18FCEu, 0xA48E8E65u, 0x94478A03u, 0x8D2587A3u, 0x87428582u, 0x86828682u,
    0x8A848B4Cu, 0x8F059126u, 0x98499E8Cu, 0x9C3BA56Eu, 0x9F0CAC11u, 0xA3CEB916u, 0x8542C45Au, 0x8080B755u,
    0x7E7FB06Bu, 0x7CFEA8B0u, 0x7B5E98A9u, 0x7B16914Eu, 0x7AFE8B04u, 0x79FD8A84u, 0x76848F7Eu, 0x721A9568u,
    0x6776A22Du, 0x61B4A7F7u, 0x5BF1AC91u, 0x506DB454u, 0x3DE599CAu, 0x492A91C7u, 0x4FAC8DEDu, 0x572F8A64u,
    0x671684A1u, 0x6E518278u, 0x743B80C0u, 0x743B7F3Fu, 0x6E517DAFu, 0x67167B7Eu, 0x572F75BBu, 0x4FAC723Au,
    0x492A6E38u, 0x51D93A4Au, 0x728A3A4Au, 0x728A1999u, 0x8D751999u, 0x8D753A4Au, 0xAE263A4Au, 0xAE265723u,
    0x8D755723u, 0x8D7577D3u, 0x728A77D3u, 0x728A5723u, 0x51D95723u, 0x8A9391C9u, 0xA57F91C9u, 0xA57FE666u,
    0x8A93E666u, 0x5A8091C9u, 0x756C91C9u, 0x756CE666u, 0x5A80E666u, 0x715F1999u, 0x8EA01999u, 0x8EA05C79u,
    0x715F5C79u, 0x8B7E8A72u, 0xA8C08A72u, 0xA8C0E666u, 0x8B7EE666u, 0x573F8A72u, 0x74818A72u, 0x7481E666u,
    0x573FE666u, 0x8AD41999u, 0xA6661999u, 0xA666E666u, 0x8AD4E666u, 0x59991999u, 0x752B1999u, 0x752BE666u,
    0x5999E666u, 0x3E86461Bu, 0x591B573Cu, 0x591B1999u, 0x74AD1999u, 0x74AD6928u, 0x8A567723u, 0x8A561999u,
    0xA5E81999u, 0xA5E888DCu, 0xC1799AC7u, 0xC179B851u, 0xA5E8A666u, 0xA5E8E666u, 0x8A56E666u, 0x8A5694ADu,
    0x74AD86B1u, 0x74ADE666u, 0x591BE666u, 0x591B74C6u, 0x3E8663A4u, 0x20B21999u, 0xDF4D5F8Eu, 0xDF4D7EFCu,
    0xA1416846u, 0xA141E666u, 0x8511E666u, 0x85115DEFu, 0x6E8F559Fu, 0x6E8FE666u, 0x5260E666u, 0x52604B47u,
    0x20B23907u, 0x57F0CC5Eu, 0x8A4433A1u, 0xAF1233A1u, 0xE1A6CC5Eu, 0xBF99CC5Eu, 0xA10D61B4u, 0x9FD45C19u,
    0x9F2C55CFu, 0x9EF44FC5u, 0x9F0C4AEBu, 0x9C8B4AEBu, 0x9C9B4FC5u, 0x9C4B55CFu, 0x9B8A5C19u, 0x9A4A61B4u,
    0x7A3DCC5Eu, 0x1E59CC5Eu, 0x50AD33A1u, 0x707933A1u, 0x3E26CC5Eu, 0x57F033A1u, 0x7A3D33A1u, 0x98C99E4Bu,
    0x9B0AAA30u, 0x9B9AB03Au, 0x9BCAB514u, 0x9E4BB514u, 0x9E3BB063u, 0x9E8CAA50u, 0x9F4CA3EEu, 0xA08C9E4Bu,
    0xBF9933A1u, 0xE1A633A1u, 0xAF12CC5Eu, 0x8A44CC5Eu, 0x1E5933A1u, 0x3E2633A1u, 0x7079CC5Eu, 0x50ADCC5Eu,
    0x467698F7u, 0x59F7A798u, 0x59F71999u, 0x75451999u, 0x7545BC12u, 0x7990BF69u, 0x7CAFC205u, 0x7EAEC3D9u,
    0x7F9CC4D9u, 0x8147C323u, 0x84FCC015u, 0x8ABABBAFu, 0x8ABA1999u, 0xA6081999u, 0xA608A766u, 0xB98998F7u,
    0xB989BB7Du, 0x8000E666u, 0x4676BB4Bu, 0xB98998F7u, 0xB989BB7Du, 0x8000E666u, 0x4676BB4Bu, 0x467698F7u,
    0x6F6BB796u, 0x70E2B8C2u, 0x7258B9BBu, 0x72581999u, 0x8DA71999u, 0x8DA7B957u, 0x8EEBB877u, 0x9062B764u,
    0x25F25F76u, 0x26725846u, 0x27F251C4u, 0x2A714BF0u, 0x2DD346EEu, 0x31F942E1u, 0x36E23FC9u, 0x3C773DBBu,
    0x429F3CCEu, 0x495B3D02u, 0x651B3FE1u, 0x6A9C3F85u, 0x6EDE3D4Cu, 0x7198397Eu, 0x72813465u, 0x72811999u,
    0x8D4D1999u, 0x8D4D3465u, 0x8E3C397Eu, 0x91083D4Cu, 0x95513F85u, 0x9AB33FE1u, 0xB7993D02u, 0xBE343CEAu,
    0xC43B3DE7u, 0xC9B03FFAu, 0xCE79430Fu, 0xD27E4714u, 0xD5BF4C09u, 0xD82351CFu, 0xD9935848u, 0xDA0D5F76u,
    0xDA0D6FBBu, 0xBF416FBBu, 0xBF416534u, 0xBE776040u, 0xBC195C7Eu, 0xB8705A38u, 0xB3C559B8u, 0x96DF5C97u,
    0x914F5C5Eu, 0x8C5D5AADu, 0x88095784u, 0x847A531Bu, 0x81D44DA6u, 0x80184727u, 0x7E724DA6u, 0x7BCC531Bu,
    0x78275784u, 0x73B25AADu, 0x6EA05C5Eu, 0x68EF5C97u, 0x4C3A59B8u, 0x478F5A14u, 0x43E65C4Du, 0x4188601Bu,
    0x40BE6534u, 0x40BE6FBBu, 0x25F26FBBu, 0x25F29044u, 0x40BE9044u, 0x40BE9ACBu, 0x41889FE4u, 0x43E6A3B2u,
    0x478FA5EBu, 0x4C3AA647u, 0x68EFA368u, 0x6EA0A3A1u, 0x73B2A552u, 0x7827A87Bu, 0x7BCCACE4u, 0x7E72B259u,
    0x8018B8D8u, 0x81D4B259u, 0x847AACE4u, 0x8809A87Bu, 0x8C5DA552u, 0x914FA3A1u, 0x96DFA368u, 0xB3C5A647u,
    0xB870A5C7u, 0xBC19A381u, 0xBE779FBFu, 0xBF419ACBu, 0xBF419044u, 0xDA0D9044u, 0xDA0DA089u, 0xD993A7B4u,
    0xD823AE25u, 0xD5BFB3DEu, 0xD27EB8CAu, 0xCE79BCD7u, 0xC9B0C005u, 0xC43BC22Eu, 0xBE34C32Bu, 0xB799C2FDu,
    0x9AB3C01Eu, 0x9551C07Au, 0x9108C2B3u, 0x8E3CC681u, 0x8D4DCB9Au, 0x8D4DE666u, 0x7281E666u, 0x7281CB9Au,
    0x7198C681u, 0x6EDEC2B3u, 0x6A9CC07Au, 0x651BC01Eu, 0x495BC2FDu, 0x429FC32Eu, 0x3C77C239u, 0x36E2C01Eu,
    0x31F9BCFBu, 0x2DD3B8EEu, 0x2A71B3F6u, 0x27F2AE30u, 0x2672A7B7u, 0x25F2A089u, 0x19992250u, 0xE6662250u,
    0xE66664C4u, 0xC7E564C4u, 0xC7E542FFu, 0x381A42FFu, 0x381A64C4u, 0x199964C4u, 0x19999B3Bu, 0x381A9B3Bu,
    0x381ABD00u, 0xC7E5BD00u, 0xC7E59B3Bu, 0xE6669B3Bu, 0xE666DDAFu, 0x1999DDAFu, 0x19996777u, 0x1EF4577Cu,
    0x25D74977u, 0x2E423D68u, 0x3836334Eu, 0x43872B53u, 0x500725A0u, 0x5DB62235u, 0x6C962111u, 0x93332111u,
    0xA04E2201u, 0xAC9C24D0u, 0xB81B297Eu, 0xC2AA2FEEu, 0xCC283800u, 0xD49541B5u, 0xDBD34CEBu, 0xE1C35981u,
    0xE6666777u, 0xC6666777u, 0xC2675C44u, 0xBC6552D8u, 0xB45F4B33u, 0xAAAA4592u, 0x9F9B4231u, 0x93334111u,
    0x6C964111u, 0x606A4234u, 0x557F459Eu, 0x4BD74B4Eu, 0x43D752FCu, 0x3DE75C5Fu, 0x3A076777u, 0x19999888u,
    0x3A079888u, 0x3DE7A3A0u, 0x43D7AD03u, 0x4BD7B4B1u, 0x557FBA61u, 0x606ABDCBu, 0x6C96BEEEu, 0x9333BEEEu,
    0x9F9BBDCEu, 0xAAAABA6Du, 0xB45FB4CCu, 0xBC65AD27u, 0xC267A3BBu, 0xC6669888u, 0xE6669888u, 0xE1C3A699u,
    0xDBD3B339u, 0xD495BE66u, 0xCC28C80Bu, 0xC2AAD014u, 0xB81BD681u, 0xAC9CDB2Fu, 0xA04EDDFEu, 0x9333DEEEu,
    0x6C96DEEEu, 0x5DB6DDCAu, 0x5007DA5Fu, 0x4387D4ACu, 0x3836CCB1u, 0x2E42C297u, 0x25D7B688u, 0x1EF4A883u,
    0x3FD45DDEu, 0x507C6402u, 0x71EF1999u, 0x85761999u, 0xA1FF5867u, 0x8F6D5867u, 0x7EE832B9u, 0x7CDC2CFDu,
    0x7C2D2A4Au, 0x7BC42835u, 0x7B602A4Au, 0x7ABE2CFDu, 0x78C332B9u, 0x607669E1u, 0xC02B8CF8u, 0xC02BA222u,
    0xA8F59988u, 0x8599E666u, 0x7212E666u, 0x5589A798u, 0x681BA798u, 0x78A0CD46u, 0x7AACD302u, 0x7B5BD5B5u,
    0x7BC4D7CAu, 0x7C28D5B5u, 0x7CCAD302u, 0x7EC5CD46u, 0x98D993A9u, 0x3FD47307u, 0x1AAD7A9Cu, 0xE552C4FBu,
    0xE552E666u, 0x1AAD9C06u, 0x1AAD1999u, 0xE55263F9u, 0xE5528563u, 0x1AAD3B04u, 0x37F4A41Eu, 0x389A9B6Bu,
    0x3A8C93C3u, 0x3DCA8D27u, 0x42548796u, 0x4808832Du, 0x4EC58006u, 0x56897E22u, 0x5F577D80u, 0x6CC97D80u,
    0x74707E0Eu, 0x7B427FB8u, 0x813F827Fu, 0x8646864Cu, 0x8A368B09u, 0x8D1090B6u, 0x93678D9Du, 0x99BE8B3Du,
    0xA01589B9u, 0xA66C8938u, 0xACCE89C1u, 0xB2A28B5Bu, 0xB7E78E06u, 0xBC8C91A7u, 0xC07C9622u, 0xC3B89B79u,
    0xC61FA18Eu, 0xC790A847u, 0xC80BAFA5u, 0xC788B73Eu, 0xC5FEBE29u, 0xC36EC464u, 0xBFF6C9D9u, 0xBBB4CE6Du,
    0xB6A8D221u, 0xB0E7D4DAu, 0xAA88D67Cu, 0xA38AD707u, 0xA38ABD17u, 0xA910BC2Eu, 0xAD56B971u, 0xB013B52Bu,
    0xB0FDAFA5u, 0xB013AA3Du, 0xAD56A5F1u, 0xA910A322u, 0xA38AA232u, 0x9EB6A2DEu, 0x9974A4E2u, 0x93C3A802u,
    0x8DA3ABFEu, 0x6DF0C216u, 0x7F0ACA59u, 0x7F0AE53Eu, 0x57A7D1A6u, 0x39E0E666u, 0x39E0CAECu, 0x43ACC402u,
    0x3E8CBD30u, 0x3AE2B599u, 0x38B0AD3Eu, 0x37F44037u, 0x389A3784u, 0x3A8C2FDCu, 0x3DCA2940u, 0x425423B0u,
    0x48081F46u, 0x4EC51C1Fu, 0x56891A3Bu, 0x5F571999u, 0x6CC91999u, 0x74701A28u, 0x7B421BD2u, 0x813F1E98u,
    0x86462265u, 0x8A362722u, 0x8D102CD0u, 0x936729B7u, 0x99BE2756u, 0xA01525D3u, 0xA66C2552u, 0xACCE25DAu,
    0xB2A22774u, 0xB7E72A1Fu, 0xBC8C2DC0u, 0xC07C323Cu, 0xC3B83792u, 0xC61F3DA7u, 0xC7904461u, 0xC80B4BBEu,
    0xC7885357u, 0xC5FE5A42u, 0xC36E607Eu, 0xBFF665F2u, 0xBBB46A86u, 0xB6A86E3Au, 0xB0E770F3u, 0xAA887295u,
    0xA38A7320u, 0xA38A5931u, 0xA9105847u, 0xAD56558Au, 0xB0135144u, 0xB0FD4BBEu, 0xB0134657u, 0xAD56420Au,
    0xA9103F3Bu, 0xA38A3E4Bu, 0x9EB63EF7u, 0x997440FCu, 0x93C3441Bu, 0x8DA34818u, 0x39E0827Fu, 0x39E06706u,
    0x43AC601Bu, 0x3E8C5949u, 0x3AE251B3u, 0x38B04957u, 0x4F0242E8u, 0x4FE248D1u, 0x52824E01u, 0x56E35277u,
    0x7A3C397Eu, 0x76F236B7u, 0x7277350Du, 0x6CC9347Fu, 0x5F57347Fu, 0x5A7E34EFu, 0x5675363Fu, 0x533C386Fu,
    0x50E33B59u, 0x4F7A3ED7u, 0x4F02A6CEu, 0x4FE2ACB8u, 0x5282B1E8u, 0x56E3B65Eu, 0x7A3C9D64u, 0x76F29A9Eu,
    0x727798F4u, 0x6CC99866u, 0x5F579866u, 0x5A7E98D6u, 0x56759A26u, 0x533C9C56u, 0x50E39F40u, 0x4F7AA2BDu,
    0x1999A3F2u, 0xE666A3F2u, 0xE666C4A0u, 0x1999C4A0u, 0x19993B5Fu, 0xE6663B5Fu, 0xE6665C0Du, 0x19995C0Du,
    0x9A4A48EAu, 0x9AFC41E3u, 0x9D123BD6u, 0xA08C36C3u, 0xA52332EFu, 0xAA9030A4u, 0xB0D32FE0u, 0xB73530A4u,
    0xBCAD32EFu, 0xC13936C3u, 0xC4A23BD6u, 0xC6AD41E3u, 0xC75C48EAu, 0xC6AD4FF0u, 0xC4A255FDu, 0xC1395B11u,
    0xBCAD5EE4u, 0xB7356130u, 0xB0D361F4u, 0xAA906130u, 0xA5235EE4u, 0xA08C5B11u, 0x9D1255FDu, 0x9AFC4FF0u,
    0x38A348EAu, 0x395541E3u, 0x3B6C3BD6u, 0x3EE636C3u, 0x437D32EFu, 0x48EA30A4u, 0x4F2C2FE0u, 0x558F30A4u,
    0x5B0632EFu, 0x5F9336C3u, 0x62FB3BD6u, 0x650741E3u, 0x65B548EAu, 0x65074FF0u, 0x62FB55FDu, 0x5F935B11u,
    0x5B065EE4u, 0x558F6130u, 0x4F2C61F4u, 0x48EA6130u, 0x437D5EE4u, 0x3EE65B11u, 0x3B6C55FDu, 0x39554FF0u,
    0x9A4AB715u, 0x9AFCB00Fu, 0x9D12AA02u, 0xA08CA4EEu, 0xA523A11Bu, 0xAA909ECFu, 0xB0D39E0Bu, 0xB7359ECFu,
    0xBCADA11Bu, 0xC139A4EEu, 0xC4A2AA02u, 0xC6ADB00Fu, 0xC75CB715u, 0xC6ADBE1Cu, 0xC4A2C429u, 0xC139C93Cu,
    0xBCADCD10u, 0xB735CF5Bu, 0xB0D3D01Fu, 0xAA90CF5Bu, 0xA523CD10u, 0xA08CC93Cu, 0x9D12C429u, 0x9AFCBE1Cu,
    0x38A3B715u, 0x3955B00Fu, 0x3B6CAA02u, 0x3EE6A4EEu, 0x437DA11Bu, 0x48EA9ECFu, 0x4F2C9E0Bu, 0x558F9ECFu,
    0x5B06A11Bu, 0x5F93A4EEu, 0x62FBAA02u, 0x6507B00Fu, 0x65B5B715u, 0x6507BE1Cu, 0x62FBC429u, 0x5F93C93Cu,
    0x5B06CD10u, 0x558FCF5Bu, 0x4F2CD01Fu, 0x48EACF5Bu, 0x437DCD10u, 0x3EE6C93Cu, 0x3B6CC429u, 0x3955BE1Cu,
    0x4DD83D20u, 0x715F3D20u, 0x715F1999u, 0x8EA01999u, 0x8EA03D20u, 0xB2273D20u, 0xB2275C79u, 0x8EA05C79u,
    0x8EA0A386u, 0xB227A386u, 0xB227C2DFu, 0x8EA0C2DFu, 0x8EA0E666u, 0x715FE666u, 0x715FC2DFu, 0x4DD8C2DFu,
    0x4DD8A386u, 0x715FA386u, 0x715F5C79u, 0x4DD85C79u, 0x610E2994u, 0x91712874u, 0x91713EF5u, 0x91F444AFu,
    0x937D4990u, 0x960E4D96u, 0x99775096u, 0x9D8E5263u, 0xA25252FDu, 0xA7325260u, 0xAB52508Au, 0xAEB24D79u,
    0xB1324963u, 0xB2B24479u, 0xB3323EBCu, 0xB3321999u, 0xD2B41999u, 0xD2B43C7Cu, 0xD20B4783u, 0xD00E517Du,
    0xCCBE5A6Au, 0xC83A622Eu, 0xC2A368ABu, 0xBBF96DE2u, 0xB45371B2u, 0xABC573FCu, 0xA25274BFu, 0x99447418u,
    0x91047225u, 0x89906EE5u, 0x83066A78u, 0x7D8364FEu, 0x79055E77u, 0x75B55703u, 0x73B84EC3u, 0x730F45B6u,
    0x610E45B6u, 0x2D4B3461u, 0x2E642D7Du, 0x31AE281Eu, 0x36B724A8u, 0x3D0C2380u, 0x438424A8u, 0x4886281Eu,
    0x4BBB2D7Du, 0x4CCC3461u, 0x4CCC3B22u, 0x4BBB4206u, 0x48864766u, 0x43844ADCu, 0x3D0C4C03u, 0x36934ADCu,
    0x31914766u, 0x2E5C41F8u, 0x2D4B3AE8u, 0x610E9B3Bu, 0x91719A1Bu, 0x9171B09Cu, 0x91F4B656u, 0x937DBB36u,
    0x960EBF3Du, 0x9977C23Du, 0x9D8EC40Au, 0xA252C4A4u, 0xA732C407u, 0xAB52C230u, 0xAEB2BF20u, 0xB132BB09u,
    0xB2B2B61Fu, 0xB332B062u, 0xB3328B40u, 0xD2B48B40u, 0xD2B4AE22u, 0xD20BB929u, 0xD00EC323u, 0xCCBECC11u,
    0xC83AD3D4u, 0xC2A3DA52u, 0xBBF9DF88u, 0xB453E359u, 0xABC5E5A2u, 0xA252E666u, 0x9944E5BFu, 0x9104E3CCu,
    0x8990E08Cu, 0x8306DC1Eu, 0x7D83D6A5u, 0x7905D01Eu, 0x75B5C8AAu, 0x73B8C06Au, 0x730FB75Cu, 0x610EB75Cu,
    0x2D4BA608u, 0x2E649F24u, 0x31AE99C4u, 0x36B7964Eu, 0x3D0C9527u, 0x4384964Eu, 0x488699C4u, 0x4BBB9F24u,
    0x4CCCA608u, 0x4CCCACC9u, 0x4BBBB3ADu, 0x4886B90Cu, 0x4384BC82u, 0x3D0CBDAAu, 0x3693BC82u, 0x3191B90Cu,
    0x2E5CB39Fu, 0x2D4BAC8Fu, 0x19992717u, 0xE6662717u, 0xE6664BE1u, 0x910BD8E8u, 0x6DBAD8E8u, 0x19994BE1u,
    0x41944BE1u, 0x7807A819u, 0x7CB0B16Bu, 0x7E58B548u, 0x7F63B80Bu, 0x802FB521u, 0x8198B14Cu, 0x8602A858u,
    0xBDAF4BE1u, 0x67963EE6u, 0x7CDE3EE6u, 0x86D44015u, 0x8F5743A1u, 0x9668498Au, 0x9BB25166u, 0x9EDD5ACAu,
    0x9FEC65B5u, 0x9F0C6F91u, 0x9C6B779Cu, 0x98797E1Fu, 0x93A78361u, 0x89238B64u, 0x84518ED5u, 0x80609267u,
    0x7DBF9660u, 0x7CDE9B0Au, 0x7DD89F7Eu, 0x80C3A229u, 0x85A2A30Du, 0x9869A30Du, 0x9869C119u, 0x8321C119u,
    0x792BBFEEu, 0x70A8BC6Du, 0x6997B695u, 0x644DAEC4u, 0x6122A555u, 0x60139A4Au, 0x60F3906Eu, 0x63948863u,
    0x678681E0u, 0x6C587C9Eu, 0x76DC749Bu, 0x7BAE712Au, 0x7F9F6D98u, 0x8240699Fu, 0x832164F5u, 0x82276081u,
    0x7F3C5DD6u, 0x7A5D5CF2u, 0x67965CF2u, 0xAD1183C1u, 0xADC77D9Fu, 0xAFE8783Cu, 0xB374739Bu, 0xB816700Fu,
    0xBD786DEEu, 0xC39A6D38u, 0xC9BD6DEEu, 0xCF1F700Fu, 0xD3C0739Bu, 0xD74D783Cu, 0xD96D7D9Fu, 0xDA2383C1u,
    0xDA2388C3u, 0xD96D8EE5u, 0xD74D9447u, 0xD3C098E9u, 0xCF1F9C75u, 0xC9BD9E96u, 0xC39A9F4Cu, 0xBD789E96u,
    0xB8169C75u, 0xB37498E9u, 0xAFE89447u, 0xADC78EE5u, 0xAD1188C3u, 0x25DC5F73u, 0x73BB737Bu, 0x73BBA08Cu,
    0x25DC8000u);

// 2:-225., 3:-45.
int cA[15] = int[](2,1,1,0,0,1,1,1,1,1,0,1,1,1,3);
int cB[15] = int[](2,1,1,1,0,1,1,1,3,1,0,1,1,1,3);
int cC[15] = int[](2,1,3,1,0,0,1,0,0,1,0,0,1,1,3);
int cD[15] = int[](1,1,0,1,0,1,1,0,1,1,0,1,1,1,3);
int cE[15] = int[](2,1,3,1,0,0,1,3,0,1,0,0,1,1,3);
int cF[15] = int[](2,1,3,1,0,0,1,3,0,1,0,0,1,0,0);
int cG[15] = int[](2,1,3,1,0,0,1,2,1,1,0,1,1,1,3);
int cH[15] = int[](2,0,2,1,0,1,1,1,1,1,0,1,1,0,1);
int cI[15] = int[](0,2,3,0,0,0,0,1,0,0,1,0,0,1,0);
int cJ[15] = int[](0,2,1,0,0,1,0,0,1,0,0,1,2,1,3);
int cK[15] = int[](2,0,2,1,2,3,1,1,1,1,0,1,1,0,3);
int cL[15] = int[](2,0,0,1,0,0,1,0,0,1,0,0,1,1,3);
int cM[15] = int[](2,2,2,1,3,1,1,0,1,1,0,1,1,0,1);
int cN[15] = int[](2,2,1,1,0,1,1,0,1,1,0,1,1,0,3);
int cO[15] = int[](2,1,1,1,0,1,1,0,1,1,0,1,1,1,3);
int cP[15] = int[](2,1,1,1,0,1,1,1,3,1,0,0,3,0,0);
int cQ[15] = int[](2,1,1,1,0,1,1,0,1,1,0,1,1,1,2);
int cR[15] = int[](2,1,1,1,0,1,1,1,3,1,0,1,3,0,3);
int cS[15] = int[](2,1,3,1,0,0,1,1,1,0,0,1,2,1,3);
int cT[15] = int[](2,1,3,0,1,0,0,1,0,0,1,0,0,1,0);
int cU[15] = int[](2,0,2,1,0,1,1,0,1,1,0,1,1,3,1);
int cV[15] = int[](2,0,2,1,0,1,1,0,1,1,0,1,0,1,3);
int cW[15] = int[](2,0,2,1,0,1,1,0,1,1,2,1,3,3,3);
int cX[15] = int[](2,0,2,1,0,1,2,1,3,1,0,1,1,0,1);
int cY[15] = int[](2,0,2,1,0,1,3,1,3,0,1,0,0,1,0);
int cZ[15] = int[](2,1,1,0,0,3,0,1,0,2,0,0,1,1,3);
int c0[15] = int[](2,1,0,1,0,1,1,0,1,1,0,1,0,1,3);
int c1[15] = int[](0,2,0,0,1,0,0,1,0,0,1,0,0,3,0);
int c2[15] = int[](2,1,1,0,0,1,2,1,3,1,0,0,1,1,3);
int c3[15] = int[](2,1,1,0,0,1,2,1,1,0,0,1,2,1,3);
int c4[15] = int[](2,0,0,1,0,0,1,0,0,1,1,3,0,1,0);
int c5[15] = int[](2,1,1,1,0,0,1,1,1,0,0,1,1,1,3);
int c6[15] = int[](2,1,3,1,0,0,1,1,1,1,0,1,1,1,3);
int c7[15] = int[](2,1,1,0,0,1,0,0,1,0,0,1,0,0,3);
int c8[15] = int[](2,1,1,1,0,1,1,1,1,1,0,1,1,1,3);
int c9[15] = int[](2,1,1,1,0,1,1,1,1,0,0,1,2,1,3);

float grids(vec2 p){
    float size = BASE_FONT_SIZE;
    float line = 0.001;
    
    float s = size*2.;
    vec2 l = vec2(3.,3.);
    vec2 q = p - s*clamp(round(p/s),-l,l); // https://iquilezles.org/articles/distfunctions/
    
    float d = abs(B(q,vec2(size)))-line;
    float d2 = B(q,vec2(size));
    float a = radians(-45.);
    d2 = abs(max(dot(q,vec2(cos(a),sin(a))),d2))-line;
    d = min(d,d2);
    return d;
}

float baseFontShape(vec2 p){
    float size = BASE_FONT_SIZE-0.001;
    float d = B(p,vec2(size));
    return d;
}

float baseFontShape2(vec2 p, float deg){
    float size = BASE_FONT_SIZE-0.001;
    float d = B(p,vec2(size));
    float a = radians(deg);
    d = max(dot(p,vec2(cos(a),sin(a))),d);
    return d;
}

float chars(vec2 p, int[15] data){
    vec2 prevP  = p;
    float size = BASE_FONT_SIZE;
    float d = 10.;
    for(int i = 0; i<data.length(); i++){
        p = prevP;
        p.x-=(float(i%3)*(size*2.))-(size*2.);
        p.y+=(float(i/3)*(size*2.))-(size*4.);
        
        if(data[i] == 1){
            float d2 = baseFontShape(p);
            d = min(d,d2);
        } else if(data[i] == 2){
            float d2 = baseFontShape2(p,-225.);
            d = min(d,d2);
        } else if(data[i] == 3){
            float d2 = baseFontShape2(p,-45.);
            d = min(d,d2);
        }
    }
    return d;
}

float drawFont(vec2 p, int char){
    float d = 10.;
    if(char == 0) {
        d = chars(p,c0);
    } else if(char == 1) {
        d = chars(p,c1);
    } else if(char == 2) {
        d = chars(p,c2);
    } else if(char == 3) {
        d = chars(p,c3);
    } else if(char == 4) {
        d = chars(p,c4);
    } else if(char == 5) {
        d = chars(p,c5);
    } else if(char == 6) {
        d = chars(p,c6);
    } else if(char == 7) {
        d = chars(p,c7);
    } else if(char == 8) {
        d = chars(p,c8);
    } else if(char == 9) {
        d = chars(p,c9);
    } else if(char == 10) {
        d = chars(p,cA);
    } else if(char == 11) {
        d = chars(p,cB);
    } else if(char == 12) {
        d = chars(p,cC);
    } else if(char == 13) {
        d = chars(p,cD);
    } else if(char == 14) {
        d = chars(p,cE);
    } else if(char == 15) {
        d = chars(p,cF);
    } else if(char == 16) {
        d = chars(p,cG);
    } else if(char == 17) {
        d = chars(p,cH);
    } else if(char == 18) {
        d = chars(p,cI);
    } else if(char == 19) {
        d = chars(p,cJ);
    } else if(char == 20) {
        d = chars(p,cK);
    } else if(char == 21) {
        d = chars(p,cL);
    } else if(char == 22) {
        d = chars(p,cM);
    } else if(char == 23) {
        d = chars(p,cN);
    } else if(char == 24) {
        d = chars(p,cO);
    } else if(char == 25) {
        d = chars(p,cP);
    } else if(char == 26) {
        d = chars(p,cQ);
    } else if(char == 27) {
        d = chars(p,cR);
    } else if(char == 28) {
        d = chars(p,cS);
    } else if(char == 29) {
        d = chars(p,cT);
    } else if(char == 30) {
        d = chars(p,cU);
    } else if(char == 31) {
        d = chars(p,cV);
    } else if(char == 32) {
       d = chars(p,cW);
    } else if(char == 33) {
       d = chars(p,cX);
    } else if(char == 34) {
       d = chars(p,cY);
    } else if(char == 35) {
       d = chars(p,cZ);
    }
    
    return d;
}

float cubicInOut(float t) {
  float u = 2.0 * t - 2.0;
  return t < 0.5
    ? 4.0 * t * t * t
    : 0.5 * u * u * u + 1.0;
}

float getTime(float t, float duration){
    return clamp(t,0.0,duration)/duration;
}

float numberAnim(vec2 p, float speed){
    float morphVal = 0.;
    float frame = mod(iTime*1.2+speed,10.0);
    float time = frame;
    
    float duration = 0.5;
    float d = drawFont(p,0);
    if(frame>=0. && frame<1.){
        time = getTime(time,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,0),drawFont(p,1),morphVal);
    } else if(frame>=1. && frame<2.){
        time = getTime(time-1.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,1),drawFont(p,2),morphVal);
    } else if(frame>=2. && frame<3.){
        time = getTime(time-2.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,2),drawFont(p,3),morphVal);
    } else if(frame>=3. && frame<4.){
        time = getTime(time-3.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,3),drawFont(p,4),morphVal);
    } else if(frame>=4. && frame<5.){
        time = getTime(time-4.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,4),drawFont(p,5),morphVal);
    } else if(frame>=5. && frame<6.){
        time = getTime(time-5.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,5),drawFont(p,6),morphVal);
    } else if(frame>=6. && frame<7.){
        time = getTime(time-6.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,6),drawFont(p,7),morphVal);
    } else if(frame>=7. && frame<8.){
        time = getTime(time-7.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,7),drawFont(p,8),morphVal);
    } else if(frame>=8. && frame<9.){
        time = getTime(time-8.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,8),drawFont(p,9),morphVal);
    } else if(frame>=9. && frame<10.){
        time = getTime(time-9.,duration);
        morphVal = cubicInOut(time);
        d = mix(drawFont(p,9),drawFont(p,0),morphVal);
    }

    return d;
}

float Hash21(vec2 p) {
    p = fract(p*vec2(234.56,789.34));
    p+=dot(p,p+34.56);
    return fract(p.x+p.y);
}

float plus(vec2 p){
    float d = min(B(p,vec2(0.001,0.02)),B(p,vec2(0.02,0.001)));
    return d;
}

vec2 symPoint(int i){
    uint v = symPts[i];
    return vec2(float(v & 0xFFFFu), float(v >> 16))/65535.0 - 0.5;
}

// exact signed distance to the glyph polygons, nonzero winding
float sdSymbol(vec2 p, int s){
    float box = length(max(abs(p)-symHalf[s],0.0));
    if(box > 0.2) return box; // far enough, lower bound is fine

    float d = 1e9;
    int wn = 0;
    int c0i = symStart[s];
    int first = c0i == 0 ? 0 : conEnd[c0i-1];
    for(int c = c0i; c < symStart[s+1]; c++){
        int last = conEnd[c];
        vec2 a = symPoint(last-1);
        for(int i = first; i < last; i++){
            vec2 b = symPoint(i);
            vec2 e = b-a, w = p-a;
            vec2 h = w - e*clamp(dot(w,e)/max(dot(e,e),1e-12),0.0,1.0);
            d = min(d,dot(h,h));
            bool below = a.y <= p.y, above = b.y > p.y;
            float side = e.x*w.y - e.y*w.x;
            if(below && above && side > 0.0) wn++;
            else if(!below && !above && side < 0.0) wn--;
            a = b;
        }
        first = last;
    }
    return (wn != 0 ? -1.0 : 1.0)*sqrt(d);
}

// hold + cubic SDF morph, same feel as the digits
float symbolAnim(vec2 p, float seed){
    float t = iTime*SYM_SPEED + seed;
    int n = int(t);
    float m = cubicInOut(clamp(fract(t)/0.5,0.0,1.0));
    int a = n % SYM_COUNT;
    int b = (n+1) % SYM_COUNT;
    if(m >= 1.0) return sdSymbol(p,b);
    float d = sdSymbol(p,a);
    if(m > 0.0) d = mix(d,sdSymbol(p,b),m);
    return d;
}

float scene(vec2 p)
{
    vec2 prevP = p;
    
    p.x+=1.;
    p.y+=1.;
    p*=2.5;
    p.y-=iTime*0.5;
    vec2 gv = fract(p)-0.5;
    vec2 id = floor(p);

    float n = Hash21(id)*36.0;
    int char = int(n);
    
    float col = 0.;
    float d = 10.;
    if(Hash21(id+17.31) < SYMBOL_RATIO){
        d = symbolAnim(gv, Hash21(id+4.2)*float(SYM_COUNT));
    } else if(char < 10){
        d = numberAnim(gv,float(n));
    } else {
        d = drawFont(gv,char);
    }
    col = mix(col,1.0,S(d,0.));
    
    d = grids(gv);
    col = mix(col,0.5,S(d,0.));
    
    p = prevP;
    
    p.y-=iTime*0.2;
    p = mod(p,0.4)-0.2;
    d = plus(p);
    col = mix(col,1.0,S(d,0.));
    
    return col;
}

float hash11(float x){
    x = fract(x*0.1031);
    x *= x+33.33;
    x *= x+x;
    return fract(x);
}

vec3 spectrum(float t){
    return clamp(1.5-abs(4.0*t-vec3(3.0,2.0,1.0)),0.0,1.0);
}

void mainImage( out vec4 fragColor, in vec2 fragCoord )
{
    vec2 uv = (fragCoord-0.5*iResolution.xy)/iResolution.y;

    // burst timing
    float slot = mod(floor(iTime*GLITCH_RATE),1024.0);
    float amt = step(1.0-GLITCH_CHANCE,hash11(slot+0.5))*GLITCH_POWER;

    // horizontal slice tearing
    float bands = mix(6.0,24.0,hash11(slot+7.3));
    float band = floor(uv.y*bands);
    float torn = step(0.65,hash11(band*13.7+slot))*amt;
    uv.x += (hash11(band*5.1+slot*3.7)-0.5)*0.12*torn;

    // prism dispersion: offset the scene per wavelength
    float spread = IDLE_DISPERSION + 0.008*amt + 0.022*torn;
    int taps = amt > 0.0 ? 7 : 3;
    vec3 acc = vec3(0.0), norm = vec3(0.0);
    for(int i = 0; i < taps; i++){
        float t = float(i)/float(taps-1);
        vec3 w = taps == 3 ? vec3(i == 0, i == 1, i == 2) : spectrum(t);
        acc += w*scene(uv + (t-0.5)*2.0*spread*vec2(1.0,0.25));
        norm += w;
    }
    vec3 col = acc/norm;

    // iridescent tint on the torn slices
    vec3 iri = 0.55+0.45*cos(6.2831*(uv.x*1.5+uv.y+iTime*0.5)+vec3(0.0,2.1,4.2));
    col *= mix(vec3(1.0),iri*1.35,clamp(torn,0.0,1.0));

    fragColor = vec4(col,1.0);
}
