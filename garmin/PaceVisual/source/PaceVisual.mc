import Toybox.Activity;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Pace Visual: mesma leitura do treino do Pace Alvo, com outra tela.
//  1. painel colorido: verde = no ritmo, azul = acelere, vermelho = segure (com palavra e segundos que faltam)
//  2. faixa da etapa: "TIRO 1/4 · 800 m"; enche de preto conforme a etapa anda
//  3. quanto falta | FC  4. pace médio e zonas de FC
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
    var mFonteTxt = null;
    var mFonteHero = null;

    function initialize() {
        PaceAlvoView.initialize();
        mFonteTxt = WatchUi.loadResource(Rez.Fonts.TxtVis);
        mFonteHero = WatchUi.loadResource(Rez.Fonts.NumHero);
    }

    // texto da fonte TxtVis com as maiúsculas centradas em yc (na fonte: base 21, maiúscula 16)
    function txt(dc as Graphics.Dc, x, yc, s as String) as Void {
        dc.drawText(x, yc - 13, mFonteTxt, s, Graphics.TEXT_JUSTIFY_CENTER);
    }

    // alvo por zona de FC: o Pace Alvo não compara; aqui a zona também vale como alvo
    function situacaoVis() {
        if (mTipo == FC && mZona != null) {
            var z = zonaFc(mFc);
            return z == null ? null : (z == mZona ? 0 : (z > mZona ? 1 : -1));
        }
        return situacao();
    }

    // palavra do painel: o que fazer agora
    function acao(dc as Graphics.Dc, sit) as String {
        if (sit == null) {
            return mTipo == FC ? "FC" : "PACE";
        }
        if (mTipo == FC) {
            return sit == 0 ? "NA FC CERTA" : (sit > 0 ? "SEGURE" : "PODE SUBIR");
        }
        if (sit == 0) {
            return "NO RITMO";
        }
        var p = sit > 0 ? "SEGURE" : "ACELERE";
        var dif = ((sit > 0 ? mLow - mValor : mValor - mHigh) + 0.5).toNumber();
        var c = p + " " + dif.format("%d") + " s";
        return dc.getTextWidthInPixels(c, mFonteTxt) <= 122 ? c : p;
    }

    function alvo() as String {
        if (mTipo == FC && mZona != null) {
            return "ALVO ZONA " + mZona.format("%d");
        }
        var l = limitesArco();
        return l == null ? "" : "ALVO " + rotuloLimite(l[0]) + "–" + rotuloLimite(l[1]);
    }

    // parte já feita da etapa, de 0 a 1
    function progresso() as Float {
        if (mTipo == LIVRE || mDurVal == null || mDurVal.toFloat() <= 0) {
            return 0.0;
        }
        var f = 0.0;
        if (mDurTipo == Activity.WORKOUT_STEP_DURATION_DISTANCE) {
            f = (mDist - mIniDist) / mDurVal.toFloat();
        } else if (mDurTipo == Activity.WORKOUT_STEP_DURATION_TIME) {
            f = (mTempo - mIniTempo) / 1000.0 / mDurVal.toFloat();
        }
        return f < 0 ? 0.0 : (f > 1 ? 1.0 : f);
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

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        if (h < 220 || w < 220) {
            PaceAlvoView.onUpdate(dc);   // só faz sentido em tela cheia
            return;
        }
        var bg = getBackgroundColor();
        var escuro = (bg == Graphics.COLOR_BLACK);
        var fg = escuro ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        dc.setColor(fg, bg);
        dc.clear();
        var cx = w / 2;
        var cy = h / 2;

        // ---- 1. painel do ritmo ----
        var sit = situacaoVis();
        var fundo = Graphics.COLOR_BLACK;
        var letra = Graphics.COLOR_WHITE;
        if (sit != null) {
            if (sit == 0) {
                fundo = Graphics.COLOR_DK_GREEN;
                letra = Graphics.COLOR_BLACK;
            } else {
                fundo = sit > 0 ? Graphics.COLOR_RED : Graphics.COLOR_DK_BLUE;
            }
        }
        dc.setColor(fundo, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(0, 0, w, 109);
        dc.setColor(letra, Graphics.COLOR_TRANSPARENT);
        txt(dc, cx, 24, acao(dc, sit));
        var valor = mTipo == FC ? (mValor != null ? mValor.format("%d") : "--") : fmtPace(mValor);
        var fonte = dc.getTextWidthInPixels(valor, mFonteHero) <= 166 ? mFonteHero : mFontePace;
        dc.drawText(cx, 60, fonte, valor, CENTRO);
        txt(dc, cx, 97, !mDiag.equals("") ? "SEM ALVO" : alvo());

        // ---- 2. faixa da etapa: parte feita em preto, o resto em cinza; a letra inverte na divisa ----
        var y0 = 110;
        var hF = 22;
        var e = etapa(dc);
        var x = (w * progresso() + 0.5).toNumber();
        if (x > 0) {
            dc.setClip(0, y0, x, hF);
            dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_BLACK);
            dc.fillRectangle(0, y0, x, hF);
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            txt(dc, cx, y0 + 11, e);
        }
        if (x < w) {
            dc.setClip(x, y0, w - x, hF);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_LT_GRAY);
            dc.fillRectangle(x, y0, w - x, hF);
            dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
            txt(dc, cx, y0 + 11, e);
        }
        dc.clearClip();

        // ---- 3. quanto falta | FC (ou pace, quando o alvo é a FC) ----
        dc.setColor(escuro ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(cx - 1, y0 + hF, 2, 56);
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
        numeroGrande(dc, xe, 166, val, mFonteDist, larg);
        var z = zonaFc(mFc);
        if (mTipo == FC) {
            dc.drawText(xd, 141, Graphics.FONT_XTINY, "PACE", CENTRO);
            numeroGrande(dc, xd, 166, fmtPace(mPaceAtual), mFonteDist, larg);
        } else {
            dc.drawText(xd, 141, Graphics.FONT_XTINY, z != null ? "FC · ZONA " + z.format("%d") : "FC", CENTRO);
            dc.setColor(corZona(z, escuro), Graphics.COLOR_TRANSPARENT);
            numeroGrande(dc, xd - 2, 168, mFc != null ? mFc.format("%d") : "--", mFonteFc, larg);
        }

        // ---- 4. zonas de FC (a atual fica mais grossa) e pace médio ----
        if (mZonasFc != null && mZonasFc.size() >= 6) {
            var r = cx - 7;
            for (var k = 1; k <= 5; k++) {
                var a0 = 225 + (k - 1) * 18;
                var atual = (z != null && z == k);
                dc.setColor(corZona(k, escuro), Graphics.COLOR_TRANSPARENT);
                dc.setPenWidth(atual ? 15 : 6);
                dc.drawArc(cx, cy, atual ? r + 2 : r + 1, Graphics.ARC_COUNTER_CLOCKWISE, a0 + 1, a0 + 17);
            }
            dc.setPenWidth(1);
        }
        var m = fmtPace(mMediaGeral);
        var lr = dc.getTextWidthInPixels("MÉDIO", Graphics.FONT_XTINY);
        var xr = cx - (lr + 5 + dc.getTextWidthInPixels(m, mFonteMed)) / 2 + lr;
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(xr, 198, Graphics.FONT_XTINY, "PACE", Graphics.TEXT_JUSTIFY_RIGHT | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(xr, 212, Graphics.FONT_XTINY, "MÉDIO", Graphics.TEXT_JUSTIFY_RIGHT | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(xr + 5, 205, mFonteMed, m, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
    }
}
