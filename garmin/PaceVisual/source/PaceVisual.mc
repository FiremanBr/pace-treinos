import Toybox.Activity;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.WatchUi;

// Pace Visual: mesma leitura do treino do Pace Alvo, com outra tela.
//  1. painel colorido: verde = no ritmo, azul = acelere, vermelho = segure (palavra e segundos que faltam)
//  2. arco do alvo em volta do painel: a parte atual fica grossa e a barrinha branca marca o ritmo exato
//  3. faixa preta da etapa: "TIRO 1/4 · 800 m", "PAUSA 3 min · PRÓX 2/4"
//  4. quanto falta | FC, pace médio (PM) e zonas de FC
class PaceVisualApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() {
        return [new PaceVisualView()];
    }
}

class PaceVisualView extends PaceAlvoView {
    const CENTRO = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
    const FORA_PACE = 20.0;  // s/km fora do alvo que levam a barrinha à ponta do arco
    const FORA_FC = 10.0;    // idem, em bpm

    // a tela do 945 reflete a luz: cores claras sobre preto ficam vivas; escuras e finas sobre branco ficam apagadas
    const VIVO_AZUL = 0x00AAFF;
    const VIVO_VERDE = 0x00FF00;
    const VIVO_VERM = 0xFF0000;
    const VIVO_ZONAS = [0xAAAAAA, 0x00AAFF, 0x00FF00, 0xFFAA00, 0xFF0000];

    var mFonteTxt = null;
    var mFonteAcao = null;
    var mFonteLim = null;    // pequena: "BPM" e limite de 5 letras (10:30)
    var mFonteLimG = null;   // mínimo e máximo do alvo
    var mFonteHero = null;

    function initialize() {
        PaceAlvoView.initialize();
    }

    // só as fontes desta tela (as do Pace Alvo não são carregadas, para poupar memória)
    function carregarFontes() as Void {
        mFonteTxt = WatchUi.loadResource(Rez.Fonts.TxtVis);
        mFonteAcao = WatchUi.loadResource(Rez.Fonts.TxtAcao);
        mFonteLim = WatchUi.loadResource(Rez.Fonts.NumLim);
        mFonteLimG = WatchUi.loadResource(Rez.Fonts.NumLimG);
        mFonteHero = WatchUi.loadResource(Rez.Fonts.NumHero);
        mFonteDist = WatchUi.loadResource(Rez.Fonts.NumDist);
        mFonteFc = WatchUi.loadResource(Rez.Fonts.NumFcV);
        mFonteMed = WatchUi.loadResource(Rez.Fonts.NumMed);
    }

    // limites do alvo [esquerda, direita]; o alvo por zona de FC também vira uma faixa em bpm
    function limites() {
        if (mTipo == FC && mZona != null) {
            if (mZonasFc == null || mZonasFc.size() < 6) {
                return null;
            }
            return [mZona == 1 ? mZonasFc[0] : mZonasFc[mZona - 1] + 1, mZonasFc[mZona]];
        }
        return limitesArco();
    }

    // -1 abaixo do alvo, 0 no alvo, 1 acima
    function situacaoVis(lim) {
        if (mTipo == FC && mZona != null) {
            if (lim == null || mFc == null) {
                return null;
            }
            return mFc < lim[0] ? -1 : (mFc > lim[1] ? 1 : 0);
        }
        return situacao();
    }

    // palavra do painel: o que fazer agora
    function acao(dc as Graphics.Dc, sit) as String {
        if (sit == null) {
            return mTipo == FC ? "FC" : "PACE";
        }
        if (mTipo == FC) {
            return sit == 0 ? "NO ALVO" : (sit > 0 ? "SEGURE" : "PODE SUBIR");
        }
        if (sit == 0) {
            return "NO RITMO";
        }
        var p = sit > 0 ? "SEGURE" : "ACELERE";
        var dif = ((sit > 0 ? mLow - mValor : mValor - mHigh) + 0.5).toNumber();
        return dif > 99 ? p : p + " " + dif.format("%d") + " s";
    }

    // lugar da barrinha no arco: 0 = ponta esquerda, 1/3 a 2/3 = dentro do alvo, 1 = ponta direita
    function posicao(lim, sit) as Float {
        var a = lim[0].toFloat();
        var b = lim[1].toFloat();
        var v = mValor.toFloat();
        var dir = mTipo == FC ? 1.0 : -1.0;       // no pace, valor menor = mais rápido
        var fora = mTipo == FC ? FORA_FC : FORA_PACE;
        var f = 0.5;
        if ((v - a) * dir < 0) {
            f = (1.0 + (v - a) * dir / fora) / 3.0;
        } else if ((v - b) * dir > 0) {
            f = (2.0 + (v - b) * dir / fora) / 3.0;
        } else if (a != b) {
            f = (1.0 + (v - a) / (b - a)) / 3.0;
        }
        // a cor tolera 3 s fora do alvo: enquanto o painel está verde, a barrinha fica na parte verde
        var min = sit == 0 ? 0.35 : 0.0;
        var max = sit == 0 ? 0.65 : 1.0;
        return f < min ? min : (f > max ? max : f);
    }

    function etapa(dc as Graphics.Dc) as String {
        if (mTipo == LIVRE) {
            return "CORRIDA LIVRE";
        }
        var tot = "";
        if (mDurVal != null) {
            if (mDurTipo == Activity.WORKOUT_STEP_DURATION_DISTANCE) {
                tot = fmtTotal(mDurVal.toFloat());
            } else if (mDurTipo == Activity.WORKOUT_STEP_DURATION_TIME) {
                tot = fmtTempoTotal(mDurVal.toFloat());
            }
        }
        if (mContador.find("TIRO") == 0) {
            return tot.equals("") ? mContador : mContador + " · " + tot;
        }
        var nome = mRotulo;
        if (nome.equals("PACE")) {
            nome = mContador.equals("") ? "CORRIDA" : "PAUSA";
        } else if (nome.equals("RECUPERAÇÃO")) {
            nome = "PAUSA";
        }
        var s = tot.equals("") ? nome : nome + " " + tot;
        if (mContador.equals("")) {
            return s;
        }
        s = s + " · " + mContador;
        if (dc.getTextWidthInPixels(s, mFonteTxt) > 226) {
            s = (tot.equals("") ? "" : tot + " · ") + mContador;
        }
        return s;
    }

    // mínimo e máximo do alvo: branco sobre preto nos cantos do painel, para não se misturar com o número do meio
    function limite(dc as Graphics.Dc, x0, x, s) as Void {
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(x0, 81, 58, 27);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, 95, dc.getTextWidthInPixels(s, mFonteLimG) <= 50 ? mFonteLimG : mFonteLim, s, CENTRO);
    }

    // retângulo no sentido do raio, do raio r0 ao r1, com meia largura l
    function risco(dc as Graphics.Dc, ang, r0, r1, l) as Void {
        var ux = Math.cos(ang);
        var uy = -Math.sin(ang);
        dc.fillPolygon([
            [120 + ux * r0 + uy * l, 120 + uy * r0 - ux * l],
            [120 + ux * r1 + uy * l, 120 + uy * r1 - ux * l],
            [120 + ux * r1 - uy * l, 120 + uy * r1 + ux * l],
            [120 + ux * r0 - uy * l, 120 + uy * r0 + ux * l]
        ]);
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth();
        if (dc.getHeight() < 180) {
            PaceAlvoView.onUpdate(dc);   // campo pequeno: só o número e o alvo
            return;
        }
        var bg = getBackgroundColor();
        var escuro = (bg == Graphics.COLOR_BLACK);
        var fg = escuro ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        var cinza = escuro ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_LT_GRAY;
        dc.setColor(fg, bg);
        dc.clear();
        var cx = 120;
        var cy = 120;

        // ---- 1. painel ----
        var lim = limites();
        var sit = situacaoVis(lim);
        var fundo = Graphics.COLOR_DK_GRAY;
        var letra = Graphics.COLOR_WHITE;
        if (sit != null) {
            if (sit == 0) {
                fundo = VIVO_VERDE;
            } else {
                fundo = sit > 0 ? VIVO_VERM : VIVO_AZUL;
            }
            letra = sit > 0 ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        }
        // aro preto atrás do arco do alvo
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(0, 0, w, 108);
        dc.setClip(0, 0, w, 107);
        dc.setColor(fundo, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(cx, cy, 107);
        dc.clearClip();
        dc.setColor(letra, Graphics.COLOR_TRANSPARENT);
        dc.drawText(cx, 40, mFonteAcao, acao(dc, sit), CENTRO);
        var valor = mTipo == FC ? (mValor != null ? mValor.format("%d") : "--") : fmtPace(mValor);
        // alvo pela FC: número um pouco à esquerda e "BPM" ao lado, para não confundir com o ritmo
        var xv = mTipo == FC ? cx - 10 : cx;
        var lv = dc.getTextWidthInPixels(valor, mFonteHero);
        dc.drawText(xv, 77, lv <= 140 ? mFonteHero : mFonteDist, valor, CENTRO);
        if (mTipo == FC) {
            dc.drawText(xv + lv / 2 + 2, 61, mFonteLim, "BPM", Graphics.TEXT_JUSTIFY_LEFT);
        }
        if (lim != null) {
            limite(dc, 0, 32, rotuloLimite(lim[0]));
            limite(dc, 182, 208, rotuloLimite(lim[1]));
        }

        // ---- 2. arco do alvo ----
        var cores = [VIVO_AZUL, VIVO_VERDE, VIVO_VERM];
        var ini = [111, 70, 30];
        var fim = [150, 110, 69];
        for (var i = 0; i < 3; i++) {
            var aqui = sit != null && sit == i - 1;
            dc.setColor(lim != null ? cores[i] : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.setPenWidth(aqui ? 11 : 6);
            dc.drawArc(cx, cy, aqui ? 114 : 116, Graphics.ARC_COUNTER_CLOCKWISE, ini[i], fim[i]);
        }
        dc.setPenWidth(1);
        if (lim != null && sit != null && mValor != null) {
            var ang = Math.toRadians(150.0 - 120.0 * posicao(lim, sit));
            // branca com contorno preto: aparece no verde, no azul, no vermelho e em cima das divisões
            dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
            risco(dc, ang, 95.5, 122, 7);
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            risco(dc, ang, 98, 122, 4.5);
        }

        // ---- 3. faixa da etapa ----
        dc.setColor(escuro ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(0, 108, w, 23);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        // (na TxtVis a maiúscula tem 16 px e começa 5 px abaixo do topo da linha)
        dc.drawText(cx, 107, mFonteTxt, etapa(dc), Graphics.TEXT_JUSTIFY_CENTER);

        // ---- 4. quanto falta | FC (ou pace, quando o alvo é a FC) ----
        dc.setColor(cinza, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(cx - 1, 131, 2, 57);
        var xe = cx - 51;
        var xd = cx + 51;
        var larg = 92;
        var rot = mTipo == LIVRE ? "DISTÂNCIA" : "ETAPA";
        var val = mResta;
        if (val.find("faltam ") == 0) {
            rot = "FALTAM";
            val = val.substring(7, val.length());
            if (mDurTipo == Activity.WORKOUT_STEP_DURATION_TIME) {
                rot = "FALTAM · min";
            }
        }
        var esp = val.find(" ");
        if (esp != null) {
            rot = rot + " · " + val.substring(esp + 1, val.length());
            val = val.substring(0, esp);
            if (val.length() > 4) {
                val = val.substring(0, 4);   // 10.25 km -> 10.2
            }
        }
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(xe, 141, Graphics.FONT_XTINY, rot, CENTRO);
        numeroGrande(dc, xe, 165, val, mFonteDist, larg);
        var z = zonaFc(mFc);
        if (mTipo == FC) {
            dc.drawText(xd, 141, Graphics.FONT_XTINY, "PACE", CENTRO);
            numeroGrande(dc, xd, 165, fmtPace(mPaceAtual), mFonteDist, larg);
        } else {
            dc.drawText(xd, 141, Graphics.FONT_XTINY, z != null ? "FC · ZONA " + z.format("%d") : "FC", CENTRO);
            dc.setColor(corZona(z, escuro), Graphics.COLOR_TRANSPARENT);
            numeroGrande(dc, xd - 2, 167, mFc != null ? mFc.format("%d") : "--", mFonteFc, larg);
        }

        // zonas de FC, sobre um arco preto: a atual fica mais grossa
        if (mZonasFc != null && mZonasFc.size() >= 6) {
            dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
            dc.setPenWidth(14);
            dc.drawArc(cx, cy, 115, Graphics.ARC_COUNTER_CLOCKWISE, 223, 317);
            if (z != null) {
                dc.setPenWidth(18);
                dc.drawArc(cx, cy, 113, Graphics.ARC_COUNTER_CLOCKWISE, 225 + (z - 1) * 18 - 1, 243 + (z - 1) * 18 + 1);
            }
            for (var k = 1; k <= 5; k++) {
                var a0 = 225 + (k - 1) * 18;
                var atual = (z != null && z == k);
                dc.setColor(VIVO_ZONAS[k - 1], Graphics.COLOR_TRANSPARENT);
                dc.setPenWidth(atual ? 14 : 8);
                dc.drawArc(cx, cy, atual ? 113 : 115, Graphics.ARC_COUNTER_CLOCKWISE, a0 + 1, a0 + 17);
            }
            dc.setPenWidth(1);
        }

        // pace médio de toda a corrida
        var m = fmtPace(mMediaGeral);
        var lr = dc.getTextWidthInPixels("PM", mFonteTxt);
        var x = cx - (lr + 5 + dc.getTextWidthInPixels(m, mFonteMed)) / 2;
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, 213 - 21, mFonteTxt, "PM", Graphics.TEXT_JUSTIFY_LEFT);
        dc.drawText(x + lr + 5, 213 - 24, mFonteMed, m, Graphics.TEXT_JUSTIFY_LEFT);
    }
}
