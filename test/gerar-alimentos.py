# Gera docs/alimentos.js. Uso: python3 test/gerar-alimentos.py <Taco_4a_edicao_2011.xls> <medidas.json>
# TACO: planilha oficial do NEPA/UNICAMP (reprodução permitida com citação da fonte). medidas.json: {id TACO: {medida: gramas}},
# valores da tabela de medidas do IBGE (POF 2008-2009) com a correspondência do projeto taco-br-mcp (licença MIT).
import json, pathlib, sys, xlrd
# id TACO | nome na tela | como a pessoa fala (o 1º nome que casar vence) | porção padrão em g
FALADOS = """
1|Arroz integral|arroz integral|100
3|Arroz branco|arroz,arroz branco|100
7|Aveia em flocos|aveia,aveia em flocos,farelo de aveia|30
8|Biscoito maisena|biscoito,bolacha,biscoito doce,bolacha doce,bolacha maria,biscoito maisena,bolacha maisena|30
9|Biscoito recheado|biscoito recheado,bolacha recheada|40
13|Biscoito cream cracker|cream cracker,biscoito salgado,bolacha salgada,bolacha de agua e sal,biscoito de agua e sal|30
16|Bolo de chocolate|bolo de chocolate|60
17|Bolo de coco|bolo de coco|60
18|Bolo simples|bolo,bolo de milho,bolo simples|60
20|Canjica com leite|canjica,mungunza|200
25|Cereal de milho|cereal,sucrilhos,cereal matinal,corn flakes|30
37|Lasanha (só a massa)|massa de lasanha|100
45|Milho verde|milho,milho verde,milho enlatado|50
48|Pão de aveia|pao de aveia|50
52|Pão de forma integral|pao integral,pao de forma integral,torrada integral|50
53|Pão francês|pao,pao frances,cacetinho,pao de sal,pao d agua|50
56|Pastel de carne|pastel,pastel de carne|90
58|Pastel de queijo|pastel de queijo|90
61|Pipoca|pipoca|30
62|Polenta|polenta,angu|100
63|Torrada|torrada|20
64|Abóbora cozida|abobora,moranga,jerimum,cabotia|80
70|Abobrinha|abobrinha|60
74|Acelga|acelga|30
75|Agrião|agriao|20
78|Alface|alface,salada verde,folhas verdes,salada de folhas|20
86|Batata-baroa|mandioquinha,batata baroa,batata salsa|100
88|Batata-doce cozida|batata doce|140
90|Batata chips|chips,batata chips,salgadinho|40
91|Batata cozida|batata,batata cozida,batata inglesa|140
93|Batata frita|batata frita,fritas,batatinha frita|110
95|Berinjela|berinjela|60
97|Beterraba|beterraba|40
99|Biscoito de polvilho|biscoito de polvilho,rosquinha de polvilho|30
100|Brócolis|brocolis|60
107|Cebola|cebola|20
109|Cenoura cozida|cenoura cozida|40
110|Cenoura crua|cenoura,cenoura ralada,cenoura crua|30
112|Chuchu|chuchu|60
116|Couve refogada|couve,couve refogada|40
118|Couve-flor|couve flor|60
120|Espinafre refogado|espinafre|40
122|Farinha de mandioca|farinha,farinha de mandioca|15
129|Aipim cozido|aipim,mandioca,macaxeira|100
131|Farofa|farofa|30
132|Aipim frito|aipim frito,mandioca frita|100
136|Nhoque|nhoque,gnocchi|200
139|Palmito|palmito|30
140|Pão de queijo|pao de queijo|50
142|Pepino|pepino|30
144|Pimentão|pimentao|20
147|Quiabo|quiabo|50
149|Repolho|repolho|40
152|Rúcula|rucula|20
157|Tomate|tomate|50
161|Salada simples|salada,salada de tomate,vinagrete,salada mista|80
162|Vagem|vagem|50
163|Abacate|abacate|100
164|Abacaxi|abacaxi|75
167|Açaí com xarope|acai,acai com xarope,acai na tigela|300
168|Polpa de açaí|polpa de acai,acai puro|100
172|Ameixa|ameixa|40
176|Bananada|bananada|40
179|Banana caturra (nanica)|banana nanica,banana caturra,banana d agua|86
180|Banana ouro|banana ouro|40
175|Banana da terra|banana da terra|100
181|Banana pacova|banana pacova|100
182|Banana prata|banana,banana prata,banana branca,banana catarina|75
189|Caqui|caqui|110
194|Figo|figo|50
198|Goiabada|goiabada|40
200|Goiaba|goiaba|170
207|Kiwi|kiwi|76
214|Laranja|laranja|180
215|Suco de laranja|suco de laranja,suco,suco natural|240
220|Limão|limao|20
222|Maçã|maca|150
225|Mamão formosa|mamao formosa|170
226|Mamão|mamao,mamao papaia,papaia|155
231|Manga|manga|140
232|Maracujá|maracuja|45
235|Melancia|melancia|200
236|Melão|melao|90
238|Bergamota|bergamota,mexerica,tangerina|135
239|Morango|morango|120
242|Pera|pera|130
244|Pêssego|pessego|60
245|Pêssego em calda|pessego em calda|60
256|Uva|uva|100
258|Suco de uva integral|suco de uva|240
260|Azeite de oliva|azeite,azeite de oliva|8
261|Manteiga|manteiga|8
263|Margarina|margarina|8
268|Óleo|oleo|8
277|Atum em lata|atum,lata de atum,atum em lata|60
280|Bacalhau|bacalhau|135
286|Camarão frito|camarao frito|100
284|Camarão|camarao|100
301|Peixe assado|peixe,peixe assado,peixe grelhado,file de peixe,tilapia,merluza,pescada|120
303|Peixe frito|peixe frito,file de peixe frito|120
315|Salmão grelhado|salmao,salmao grelhado|120
319|Sardinha em lata|sardinha,sardinha em lata|60
326|Carne moída|carne moida,guisado,guisadinho|100
331|Almôndega|almondega,bolinho de carne|50
338|Charque|charque,carne seca,carne de sol|80
340|Bife à milanesa|bife a milanesa,milanesa,bife milanesa|120
346|Bife de contrafilé|bife,contra file,contrafile,entrecot|100
347|Costela de boi|costela,costela de boi,costela bovina,costela assada|120
353|Cupim|cupim|100
356|Fígado|figado,bife de figado|100
358|Filé-mignon|file mignon,mignon|100
362|Fraldinha|fraldinha,vazio|100
368|Maminha|maminha|100
370|Alcatra|alcatra,carne assada,churrasco,carne de churrasco|100
371|Carne de panela|carne de panela,musculo,carne cozida,picadinho,carne ensopada|100
377|Carne magra grelhada|carne,patinho,carne vermelha,carne grelhada,carne bovina,carne de gado|100
381|Picanha|picanha|100
386|Coxinha|coxinha|110
388|Croquete|croquete|50
389|Empada|empada,empadinha|55
391|Asinha de frango crua|asa de frango crua|60
395|Coração de frango|coracao,coracao de frango,coracaozinho,coracaozinho de galinha|60
396|Coxa de frango|coxa de frango,coxa|65
401|Frango à milanesa|frango a milanesa,frango empanado,nuggets,file de frango a milanesa|120
403|Frango assado|frango assado,galinha assada,galeto|120
404|Frango cozido|frango cozido,galinha,frango ensopado,frango desfiado,galinhada|100
410|Peito de frango grelhado|frango,peito de frango,file de frango,frango grelhado,file de peito de frango,bife de frango|100
411|Sobrecoxa de frango|sobrecoxa,sobrecoxa de frango|80
417|Hambúrguer (só a carne)|hamburguer grelhado,carne de hamburguer|80
420|Linguiça de frango|linguica de frango|60
423|Linguiça|linguica,linguica de porco,salsichao|60
424|Mortadela|mortadela|30
425|Peito de peru|peito de peru,blanquet de peru,peru|30
429|Bisteca de porco|bisteca,bisteca de porco,chuleta de porco,chuleta|100
430|Costelinha de porco|costelinha,costelinha de porco,costela de porco|120
432|Lombo de porco|lombo,lombo de porco,carne de porco,porco|100
435|Pernil|pernil|100
439|Presunto|presunto|30
440|Quibe assado|quibe assado|80
442|Quibe frito|quibe,kibe|80
443|Salame|salame|25
445|Torresmo|torresmo,bacon,toucinho|20
447|Creme de leite|creme de leite,nata|15
448|Iogurte natural|iogurte natural|170
449|Iogurte desnatado|iogurte desnatado|170
451|Iogurte de morango|iogurte,iogurte de morango,danone|170
453|Leite condensado|leite condensado|20
455|Leite achocolatado|achocolatado pronto,leite achocolatado,toddynho,nescau pronto,leite com chocolate|200
460|Leite fermentado|yakult,leite fermentado|80
461|Queijo minas|queijo minas,queijo fresco,queijo branco,queijo minas frescal,queijo colonial|45
463|Queijo muçarela|queijo,mussarela,mucarela,mozarela,queijo mussarela|20
464|Queijo parmesão|parmesao,queijo ralado,queijo parmesao|10
467|Queijo prato|queijo prato,queijo lanche|20
468|Requeijão|requeijao|15
469|Ricota|ricota|45
470|Isotônico|isotonico,gatorade,powerade|500
471|Café sem açúcar|cafe,cafezinho,cafe preto,cafe puro,cafe expresso,expresso|50
472|Cachaça|cachaca,pinga|50
473|Caldo de cana|caldo de cana,garapa|300
474|Cerveja|cerveja,chope,latinha de cerveja|350
475|Chá sem açúcar|cha,cha de erva doce,cha de camomila,cha verde|200
476|Chimarrão|chimarrao,cha mate,mate|200
478|Água de coco|agua de coco|240
480|Refrigerante|refrigerante,refri,coca,coca cola,pepsi|350
481|Guaraná|guarana|350
484|Omelete de queijo|omelete,omelete de queijo|120
486|Clara de ovo|clara,clara de ovo|34
488|Ovo cozido|ovo,ovo cozido|50
490|Ovo frito|ovo frito,ovo mexido|50
491|Achocolatado em pó|achocolatado,nescau,toddy|16
493|Açúcar mascavo|acucar mascavo|10
494|Açúcar|acucar|10
495|Chocolate ao leite|chocolate,chocolate ao leite,bombom,barra de chocolate|25
498|Chocolate meio amargo|chocolate amargo,chocolate meio amargo,chocolate 70|25
499|Cocada|cocada|50
501|Doce de leite|doce de leite|25
507|Mel|mel|15
509|Quindim|quindim|40
510|Rapadura|rapadura|25
521|Azeitona|azeitona|15
524|Maionese|maionese|15
526|Arroz carreteiro|carreteiro,arroz carreteiro,arroz de carreteiro|250
527|Baião de dois|baiao de dois|250
529|Bife a cavalo|bife a cavalo|150
533|Cuscuz de milho|cuscuz,cuscuz de milho|135
536|Mondongo|dobradinha,mondongo|200
537|Estrogonofe de carne|estrogonofe,strogonoff,estrogonofe de carne,strogonoff de carne|150
538|Estrogonofe de frango|estrogonofe de frango,strogonoff de frango|150
539|Feijão tropeiro|feijao tropeiro,tropeiro|150
540|Feijoada|feijoada|250
542|Macarrão à bolonhesa|macarrao a bolonhesa,macarrao com carne moida,massa com carne moida,espaguete a bolonhesa,massa a bolonhesa,macarronada|250
545|Maionese de batata|salada de maionese,maionese de batata,salada de batata|120
546|Legumes no vapor|legumes,verdura,salada de legumes|80
547|Salpicão|salpicao|120
551|Tapioca com manteiga|tapioca,tapioca com manteiga|70
553|Vaca atolada|vaca atolada|250
556|Yakisoba|yakisoba|300
558|Amendoim|amendoim|30
560|Ervilha|ervilha|30
561|Feijão|feijao,feijao carioca|90
567|Feijão preto|feijao preto|90
577|Lentilha|lentilha|90
579|Paçoca|pacoca|20
580|Pé de moleque|pe de moleque|20
582|Leite de soja|leite de soja|200
584|Tofu|tofu|80
588|Castanha-de-caju|castanha,castanha de caju,mix de castanha|20
589|Castanha-do-pará|castanha do para,castanha do brasil|8
587|Amêndoa|amendoa|20
593|Gergelim|gergelim|5
594|Linhaça|linhaca|10
595|Pinhão|pinhao|50
597|Nozes|noz,nozes|15
"""
# fora da TACO: valores médios aproximados por 100 g (kcal|proteína|carboidrato|gordura), marcados como estimativa na tela
ESTIMADOS = """
e1|Leite integral|leite,leite integral|200|61|3.2|4.8|3.3
e2|Leite semidesnatado|leite semidesnatado|200|46|3.2|4.8|1.5
e3|Leite desnatado|leite desnatado|200|35|3.4|5|0.2
e4|Café com leite|cafe com leite,pingado|200|35|1.7|2.8|1.7
e5|Macarrão cozido|macarrao,massa,espaguete,macarrao ao sugo,macarrao alho e oleo|200|158|5.8|31|0.9
e6|Miojo pronto|miojo,lamen,macarrao instantaneo|400|95|2.2|13|3.8
e7|Lasanha|lasanha,lasanha a bolonhesa|250|155|9|13|7.5
e8|Pizza|pizza,pizza de calabresa,pizza de mussarela|110|266|11|33|10
e9|Hambúrguer (lanche)|hamburguer,x burguer,x salada,cheeseburger,burger,lanche do mcdonalds|220|250|13|24|11.5
e10|Xis|xis,x tudo,xis salada,xis coracao|450|235|12|20|12
e11|Cachorro-quente|cachorro quente,hot dog|250|220|8|22|11
e12|Sanduíche de presunto e queijo|sanduiche,misto quente,misto,sanduiche de presunto e queijo,pao com presunto e queijo,torrada de presunto e queijo,sanduiche natural|130|260|13|28|10.5
e13|Pão de forma|pao de forma,pao branco,fatia de pao|50|265|8.5|50|3.3
e14|Pão de hambúrguer|pao de hamburguer|60|280|8.5|50|4.5
e15|Whey protein|whey,whey protein,proteina em po|30|390|78|9|5
e16|Granola|granola|40|420|10|66|13
e17|Pasta de amendoim|pasta de amendoim,manteiga de amendoim|15|590|25|20|48
e18|Batata palha|batata palha|20|560|5|50|38
e19|Grão-de-bico cozido|grao de bico|90|164|8.9|27|2.6
e20|Sorvete|sorvete|120|207|3.5|24|11
e21|Picolé|picole|60|130|1|28|2
e22|Pudim|pudim,pudim de leite|120|190|5|32|5
e23|Brigadeiro|brigadeiro,negrinho,docinho,beijinho,branquinho|20|390|4.5|60|14.5
e24|Vinho tinto|vinho,vinho tinto,taca de vinho|150|85|0.1|2.6|0
e25|Destilado|vodka,whisky,gin,rum,tequila|50|231|0|0|0
e26|Caipirinha|caipirinha|250|120|0|13|0
e27|Refrigerante zero|refrigerante zero,coca zero,coca cola zero,refri zero,guarana zero,pepsi zero|350|0|0|0|0
e28|Água|agua,agua com gas,agua mineral|250|0|0|0|0
e29|Barra de cereal|barrinha,barra de cereal,barrinha de cereal|22|390|5|72|9
e30|Barra de proteína|barra de proteina,barrinha de proteina|45|370|33|33|12
e31|Gel de carboidrato|gel,gel de carboidrato,carb gel|30|270|0|67|0
e32|Iogurte grego|iogurte grego|100|115|6|13|4.5
e33|Iogurte proteico|iogurte proteico,yopro|250|62|6|7.5|0.6
e34|Sushi|sushi,combinado japones,temaki,comida japonesa|200|150|6.5|24|3
e35|Esfiha|esfiha,esfirra|80|260|11|33|9
e36|Croissant|croissant|60|406|8|46|21
e37|Sonho|sonho,rosquinha,donut|80|390|6|47|20
e38|Cuca|cuca|80|340|6|55|11
e39|Risoto|risoto|250|150|4.5|21|5
e40|Purê de batata|pure,pure de batata|120|105|2|15|4
e41|Sopa de legumes|sopa,sopa de legumes,caldo de legumes|350|45|2|7|1
e42|Canja|canja,canja de galinha,sopa de galinha|350|60|4.5|6|2
e43|Ketchup|ketchup,catchup|12|110|1.2|26|0.2
e44|Mostarda|mostarda|10|66|4|6|3.5
e45|Molho de tomate|molho de tomate,molho|60|45|1.4|8|1
e46|Salsicha|salsicha|50|300|12|3|27
e47|Panqueca de carne|panqueca,panqueca de carne|120|170|9|15|8
e48|Panqueca de banana e aveia|panqueca de banana,panqueca de aveia|100|180|8|22|6.5
e49|Escondidinho|escondidinho|300|140|7.5|13|6.5
e50|Torta salgada|torta salgada,torta de frango,quiche|120|250|9|24|13
e51|Torta doce|torta,torta doce,torta de limao,cheesecake|100|310|4.5|37|16
e52|Geleia|geleia,chimia,schmier,chimier|15|250|0.4|62|0.1
e53|Gelatina|gelatina|120|62|1.4|14|0
e54|Uva-passa|uva passa,passas|20|300|3|79|0.5
e55|Tâmara|tamara|24|280|2.5|75|0.4
e56|Vitamina de frutas|vitamina,vitamina de banana,vitamina de fruta,batida de banana|300|80|2.8|13|2
e57|Energético|energetico,red bull,monster|250|45|0|11|0
e58|Adoçante|adocante,stevia|1|0|0|0|0
e59|Creatina|creatina|5|0|0|0|0
e60|Crepioca|crepioca|100|190|9|20|8
e61|Panetone|panetone,chocotone|80|380|6.5|53|16
e62|Rabanada|rabanada|80|300|7|36|14
e63|Capuccino pronto|capuccino,cappuccino|200|65|2.2|9|2.2
e64|Pave|pave,mousse|100|250|4|32|12
e65|Ameixa seca|ameixa seca,ameixa preta seca|8|240|2.2|64|0.4
e66|Mix de castanhas|mix de castanhas,mix de oleaginosas,oleaginosas,mix de nozes|30|600|17|22|52
e67|Bombom Negresco|bombom negresco,chocolate negresco,negresco especialidades|19.5|462|4.1|66.7|19.5
e68|Bombom Charge|bombom charge,charge|20|495|6.0|60.0|25.0
e69|Bombom Smash|bombom smash,smash|20|475|3.5|70.0|20.0
"""
wb = xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)
pof = json.load(open(sys.argv[2]))
num = lambda v, c=1: round(max(v, 0), c) if isinstance(v, (int, float)) else 0
taco = {int(l[0]): l for l in (wb.row_values(r) for r in range(wb.nrows)) if isinstance(l[0], float)}
fal = {}
for ln in FALADOS.strip().splitlines():
    i, n, ap, por = ln.split('|'); assert int(i) in taco and int(i) not in fal, ln; fal[int(i)] = (n, ap.split(','), float(por))
sai, vistos = [], {}
def reg(ap, i):
    for a in ap:
        assert a not in vistos, (a, i, vistos[a]); vistos[a] = i
for i, l in taco.items():
    if not isinstance(l[3], (int, float)): continue  # sem energia na TACO
    n, ap, por = fal.get(i) or (' '.join(l[1].split()), [], 100)
    reg(ap, i)
    f = [i, n, round(l[3]), num(l[5]), num(l[8]), num(l[6]), int(por), ap]
    m = pof.get(str(i))
    if m: f.append({k: v for k, v in m.items() if k != 'porcao'})
    sai.append(f)
for ln in ESTIMADOS.strip().splitlines():
    i, n, ap, por, k, p, c, g = ln.split('|'); ap = ap.split(','); reg(ap, i)
    sai.append([i, n, float(k) if '.' in k else int(k), float(p), float(c), float(g), int(por), ap])
cab = """// Gerado por test/gerar-alimentos.py: não edite à mão.
// Composição por 100 g: TACO, 4ª ed. (NEPA/UNICAMP, 2011). Itens com id "e..." não estão na TACO e são médias aproximadas.
// Medidas caseiras: IBGE, POF 2008-2009; correspondência com a TACO do projeto taco-br-mcp (MIT).
// [id, nome, kcal, proteína, carboidrato, gordura, porção padrão (g), nomes falados, medidas (g)]
"""
out = pathlib.Path(__file__).resolve().parent.parent / 'docs/alimentos.js'
out.write_text(cab + 'const D = [\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in sai) + """
];
export const ALIMENTOS = D.map(([id, nome, k, p, c, g, porcao, ap, med]) => ({ id: String(id), nome, k, p, c, g, porcao, ap, med: med || {}, est: typeof id === 'string' }));
export const PELO_ID = new Map(ALIMENTOS.map((a) => [a.id, a]));
""")
print(len(sai), 'alimentos', out.stat().st_size, 'bytes')
