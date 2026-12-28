"""Original editable vector illustration grammar.
Layered silhouette, light/shadow material bands, contour and perspective
are independent of narration retrieval. No raster, fonts, assets or model.
Each class is a bounded original schematic illustration—not a photo survey.
"""
import re,math
def rgb(c):return tuple(int(c[i:i+2],16) for i in (1,3,5))
def mix(a,b,t):return '#'+''.join(f'{round(x+(y-x)*max(0,min(1,t))):02x}' for x,y in zip(rgb(a),rgb(b)))
class Art:
    def __init__(self,w,h,base,light='#D5E8DF',dark='#102A39'):
        self.w=w;self.h=h;self.base=base;self.light=light;self.dark=dark;self.paths=[]
    def p(self,d,c=None,o=1):self.paths.append((d,c or self.base,'none',0,o));return self
    def s(self,d,c=None,w=.8,o=.9):self.paths.append((d,'none',c or self.light,w,o));return self
    def e(self,x,y,rx,ry,c,o=1):
        return self.p(f'M {x} {y-ry} A {rx} {ry} 0 1 1 {x} {y+ry} A {rx} {ry} 0 1 1 {x} {y-ry} Z',c,o)
    def material(self,silhouette,shade,highlight,base=None):
        # Separate editable form, bounce shadow and light-facing plane.
        b=base or self.base;self.p(silhouette,b);self.p(shade,mix(b,self.dark,.58));self.p(highlight,mix(b,self.light,.52),.88);return self
    def rect(self,x,y,w,h,c,o=1):return self.p(f'M {x} {y} H {x+w} V {y+h} H {x} Z',c,o)
    def compact(self):
        # Same-style consecutive repeated subpaths remain editable as
        # one native path. The independent repeated hardware below is
        # painted in disjoint bands so batching does not break occlusion.
        out=[]
        for path in self.paths:
            if out and out[-1][1:]==path[1:] and len(out[-1][0])+len(path[0])<15000:
                out[-1]=(out[-1][0]+' '+path[0],*path[1:])
            else:out.append(path)
        return out
    def done(self,name):return name,(0,0,self.w,self.h),self.compact()
def diver():
    a=Art(214,122,'#254A56','#BADBDD','#0D2636')
    # Rear fin and leg, separated in depth from closer articulated leg.
    a.material('M 135 63 C 157 62 166 66 179 70 L 188 66 194 74 181 81 C 160 77 148 77 132 74 Z',
      'M 136 69 L 181 81 194 74 184 76 158 72 Z','M 138 63 C 156 63 169 68 178 70 L 177 73 153 70 Z','#355360')
    a.p('M 184 69 L 197 56 212 54 211 60 203 70 191 78 184 75 Z','#345A61');a.p('M 194 65 L 207 58 201 68 191 76 Z','#6B9A9B');a.s('M 196 64 L 203 60 M 193 69 L 200 66','#B3C9BB',.55)
    # Swim torso and near leg bent at knee.
    a.material('M 68 43 C 82 37 111 42 135 54 Q 145 59 146 68 C 141 81 128 85 115 79 L 92 68 Q 72 64 62 54 Z',
      'M 66 54 Q 93 62 109 71 Q 131 85 145 69 Q 142 83 127 84 L 91 68 Q 73 65 66 54 Z',
      'M 72 43 C 91 39 112 47 129 55 L 121 60 Q 98 50 73 49 Z')
    a.material('M 130 68 Q 149 67 158 79 L 174 90 186 86 191 94 177 103 C 166 105 153 94 141 87 L 126 79 Z',
      'M 129 77 L 141 87 Q 167 110 177 103 L 191 94 183 96 171 95 153 81 Z',
      'M 137 69 Q 149 69 157 79 L 172 90 168 92 153 83 Z','#3C626B')
    a.p('M 182 89 L 196 84 210 85 213 91 204 99 191 103 181 98 Z','#1C3D49');a.p('M 187 90 L 199 88 208 88 202 94 191 98 Z','#50858E');a.s('M 196 89 L 204 89 M 192 93 L 199 92','#92B8B5',.6)
    # Scuba cylinder in brushed metal, cap and harness.
    a.material('M 78 27 Q 74 18 82 16 L 129 29 Q 137 31 135 40 Q 135 48 126 48 L 80 35 Q 76 34 78 27 Z',
      'M 79 31 L 129 45 Q 135 42 135 37 L 134 43 Q 132 50 125 48 L 80 35 Z',
      'M 82 20 L 128 32 Q 131 34 130 36 L 81 25 Z','#7F989D')
    a.p('M 77 23 L 72 22 71 28 77 31 Z','#55727C');a.s('M 72 24 Q 60 22 54 33 Q 47 42 49 48','#172F3C',2.2)
    for x,y in [(92,25),(118,33)]:
        a.p(f'M {x} {y-3} L {x+4} {y-2} {x+1} {y+14} {x-3} {y+13} Z','#34464F');a.s(f'M {x} {y-2} L {x-2} {y+12}','#C0C6B3',.55)
    a.p('M 73 42 L 86 40 95 64 87 67 77 55 Z','#1D3945');a.p('M 120 51 L 128 54 124 77 117 75 Z','#1C3945')
    a.s('M 83 43 Q 92 50 94 61 M 105 48 L 118 54 M 107 76 L 123 81','#80A4A5',.65,.7)
    # Rear arm and closer arm, glove fingers with natural silhouette.
    a.material('M 70 47 Q 63 46 59 52 L 48 64 34 57 28 64 42 74 Q 50 77 55 70 L 75 56 Z',
      'M 73 54 L 55 70 Q 50 77 42 74 L 28 64 36 68 47 69 62 57 Z',
      'M 68 48 L 60 53 48 64 43 63 61 48 Z','#41646C')
    a.p('M 31 58 L 24 55 20 59 23 64 28 67 34 64 Z','#23434E')
    a.material('M 65 54 Q 76 55 74 65 L 60 83 Q 54 89 48 85 L 25 72 30 65 50 75 58 60 Z',
      'M 71 65 L 60 83 Q 54 89 48 85 L 25 72 30 72 53 80 62 68 Z',
      'M 64 55 Q 70 56 70 60 L 56 78 51 76 Z','#4B737A')
    a.p('M 28 65 L 22 62 17 63 16 67 21 74 26 75 31 70 Z','#24444E');a.s('M 20 66 L 25 70 M 23 64 L 28 68','#6B8E94',.6)
    # Hood, face profile & mask: no cartoon circle or smile.
    a.material('M 42 28 C 56 26 65 35 64 46 Q 61 57 51 60 Q 38 61 32 51 L 29 43 Q 27 34 42 28 Z',
      'M 59 34 Q 66 43 61 54 Q 57 61 48 60 L 36 53 48 55 Q 57 53 59 34 Z',
      'M 33 35 Q 45 24 55 31 L 57 36 Q 44 33 34 42 Z','#284B55')
    a.p('M 31 40 Q 41 35 53 38 L 50 46 Q 48 51 42 49 L 33 48 29 45 Z','#7FA6A8');a.p('M 33 41 L 48 39 47 45 35 46 Z','#BDD8CD');a.p('M 31 48 L 28 50 30 55 39 56 44 51 Z','#C4B6A1')
    a.p('M 29 47 L 20 48 20 55 31 55 34 51 Z','#203846');a.p('M 19 48 L 16 49 17 54 22 55 23 50 Z','#557781')
    a.s('M 20 51 Q 37 60 63 30 Q 69 22 75 25','#18333D',2.3);a.s('M 23 50 Q 38 56 61 29','#91B4B3',.65,.7)
    a.s('M 47 30 Q 56 33 58 38 M 52 54 L 58 51 M 79 55 Q 92 61 105 64 M 143 76 L 151 84','#A0B9B5',.7,.76)
    # Reflective ribbing, seams and fin thickness.
    a.s('M 93 52 L 91 58 M 99 54 L 97 60 M 105 56 L 103 62 M 149 65 L 146 71 M 154 67 L 151 73','#98B5B6',.6,.72)
    return a.done('Scuba diver · layered aquatic illustration')
def liner(wreck=True):
    a=Art(250,128,'#48616D','#B8D4D0','#152B3B')
    if wreck:
        a.e(129,111,115,9,'#182F3B',.70);a.e(74,112,61,5,'#496B73',.26);a.e(204,113,35,4,'#496B73',.25)
    # asymmetric main bow, broken stern. Vary deck angles rather than
    # mirror two passenger ships; original conceptual wreck.
    bow='M 9 66 Q 20 62 36 60 L 150 61 151 69 144 74 153 80 140 82 146 88 137 99 Q 88 109 46 108 Q 22 103 15 81 Z'
    a.material(bow,'M 15 81 Q 27 94 50 98 Q 102 100 140 88 L 137 99 Q 88 109 46 108 Q 22 103 15 81 Z','M 9 66 Q 20 62 36 60 L 150 61 151 69 39 70 Q 20 69 14 73 Z','#566D74')
    a.p('M 19 84 Q 51 97 92 95 L 141 86 143 91 137 99 Q 88 109 46 108 Q 26 103 19 84 Z','#6A625B',.88)
    a.p('M 22 75 Q 67 79 143 73 L 147 77 Q 73 85 24 80 Z','#263E49')
    # stern separate shorter, visibly torn superstructure
    a.material('M 166 67 L 173 61 229 62 Q 242 67 246 75 L 240 88 Q 223 106 188 106 L 170 98 164 89 173 84 164 79 172 74 Z',
      'M 164 89 L 170 98 188 106 Q 223 106 240 88 L 244 81 Q 221 96 191 96 Z',
      'M 173 61 L 229 62 Q 242 67 246 75 L 239 72 175 72 166 67 Z','#465C66')
    a.p('M 173 89 Q 201 96 237 86 L 231 94 Q 209 108 188 106 L 172 98 Z','#625B57',.88)
    # Perspective deck tiers with irregular damaged ends.
    a.p('M 38 55 L 148 55 146 64 38 64 20 61 Z','#839396')
    a.p('M 38 51 L 46 43 141 43 146 51 138 54 149 57 38 57 Z','#718891')
    a.p('M 49 36 L 137 36 139 44 43 44 Z','#9AA8A5')
    a.p('M 52 31 L 126 31 137 36 49 36 Z','#B1BEBA')
    a.p('M 62 27 L 92 27 98 33 57 33 Z','#465F68');a.p('M 66 23 L 86 23 90 28 62 28 Z','#879C9D')
    a.p('M 105 29 L 120 29 126 36 103 36 Z','#4E6A72')
    a.p('M 176 56 L 226 52 236 63 173 64 179 60 Z','#76898B')
    a.p('M 187 46 L 221 45 228 52 180 56 Z','#9BA9A5')
    a.p('M 193 39 L 208 37 218 45 187 46 Z','#7F9293')
    # Broken, fallen deck/stack remnants instead of intact duplicate funnels.
    a.p('M 76 29 L 73 15 83 13 88 27 Z','#85736A');a.p('M 73 15 L 83 13 85 17 74 19 Z','#344B53')
    a.p('M 114 32 L 118 19 129 22 124 35 Z','#786A62');a.p('M 118 19 L 129 22 127 26 117 23 Z','#344B53')
    a.p('M 201 46 L 205 29 216 34 214 45 Z','#74665F')
    a.p('M 147 60 L 159 64 152 71 156 81 145 83 152 91 137 99 140 82 153 80 144 74 151 69 Z','#213B48')
    a.p('M 166 67 L 155 70 162 76 154 84 165 88 161 97 170 98 164 89 173 84 164 79 172 74 Z','#203844')
    # Deliberate panel seams, portholes, damaged rails and structural ribs.
    for x in range(42,143,7):a.rect(x,47,3.4,3.5,'#263E48',.94)
    for x in range(42,143,7):a.rect(x,48,1.1,1.9,'#9AB4B2',.5)
    for x in range(42,143,14):a.s(f'M {x} 58 V 63','#303F45',.45,.78)
    for x in range(191,228,6):a.rect(x,48,3,3,'#263E48',.93)
    for x in range(36,139,8):a.e(x,77,1.25,1.1,'#243843')
    for x in range(36,139,8):a.e(x-.15,76.7,.38,.35,'#A0A9A0',.55)
    for x in range(184,235,8):a.e(x,77,1.1,.9,'#233A43')
    for x in range(47,137,9):
        a.s(f'M {x} 66 V 70 M {x+1} 89 L {x-1} 96','#9FB5B0',.38,.49)
    for x in range(42,139,8):a.s(f'M {x} 41 V 35','#B0C0B8',.46,.7)
    a.s('M 42 35 H 81 M 84 36 L 94 34 107 37 M 113 35 L 132 36 M 185 45 L 221 44','#A9BEBB',.66,.6)
    a.s('M 33 65 L 45 63 136 65 M 177 67 L 232 67 M 49 104 Q 95 105 134 95 M 191 101 Q 222 100 235 92','#B4ADA0',.64,.62)
    a.s('M 34 59 L 57 16 M 57 16 L 66 34 M 57 16 L 33 44 M 211 44 L 229 24 M 229 24 L 232 53','#6F878A',.9,.75)
    for i in range(7):
        x=146+i*2;a.s(f'M {x} {70+i*2} L {x+5} {73+i*2}','#8B9690',.65,.63)
    for d in ['M 29 89 L 39 91 43 96','M 82 86 L 93 87 100 93','M 121 88 L 126 90 129 94','M 195 91 L 199 96 208 97','M 226 75 L 235 77']:
        a.s(d,'#B89B7F',.6,.54)
    # Sediment and shadow are independent paths, not a baked raster.
    if wreck:
        for x,y in [(12,109),(33,113),(78,111),(131,109),(160,112),(203,109),(238,113)]:a.s(f'M {x} {y} Q {x+5} {y-1} {x+12} {y}','#729094',.6,.38)
    return a.done('Ocean liner wreck · layered conceptual reconstruction')
def snailfish():
    a=Art(220,114,'#D2D6C8','#F2E8D6','#526E79')
    # translucent dorsal/caudal membrane and body taper
    a.p('M 55 34 Q 83 15 111 29 C 143 42 167 51 189 48 L 213 38 207 55 215 73 191 67 C 165 68 142 78 112 88 Q 85 99 65 81 Z','#91ABA9',.67)
    a.p('M 62 35 Q 101 21 128 39 Q 170 57 195 50 L 210 43 201 57 209 69 191 63 Q 153 73 126 83 Q 90 97 66 78 Z','#C0CDCA',.53)
    for i in range(11):
        x=92+9*i;y=30+1.58*i;a.s(f'M {x} {y+11} Q {x+2} {y+1} {x+7} {y-1}','#D9E0D1',.58,.58)
        yy=79-1.3*i;a.s(f'M {x} {yy-8} Q {x+2} {yy+2} {x+6} {yy+3}','#738F94',.5,.57)
    sil='M 19 58 C 15 35 31 17 58 18 C 89 17 111 38 142 46 Q 173 53 198 54 Q 206 54 207 58 Q 207 63 197 64 C 165 65 145 75 115 83 Q 82 98 50 91 C 28 86 18 75 19 58 Z'
    a.material(sil,'M 20 65 C 30 76 49 82 73 81 Q 111 81 144 68 L 198 60 Q 206 63 197 64 C 165 65 145 75 115 83 Q 82 98 50 91 C 28 86 18 75 20 65 Z',
      'M 25 49 Q 34 24 59 24 Q 83 24 106 40 Q 86 43 64 37 Q 44 34 29 57 Z','#C6D1C9')
    a.p('M 38 45 Q 40 31 59 28 C 81 29 98 46 115 52 Q 95 62 65 56 Q 48 55 38 45 Z','#F1E5D8',.56)
    a.p('M 75 71 Q 111 58 151 62 Q 171 62 189 59 Q 150 76 109 81 Q 86 88 67 84 Z','#95AFAE',.55)
    a.p('M 45 58 Q 61 44 83 49 Q 103 56 98 73 Q 84 87 63 80 Q 51 75 45 58 Z','#B3C5C1',.8)
    a.p('M 53 57 Q 74 51 92 61 L 89 71 Q 69 64 56 64 Z','#E2E0D1',.4)
    # Pectoral fan ribs follow curved membrane instead of a rigid triangle.
    for i in range(7):
        x=55+i*5;y=58+i*.4;a.s(f'M 58 55 Q {x+1} {y+7} {x+8} {77-i*.65}','#7E969B',.65,.62)
    a.e(37,43,7.2,6.5,'#8FA7A7',.75);a.e(36.5,42.8,4.2,4.3,'#253D4A',.96);a.e(35.2,41.1,1.25,1.1,'#DDE9DE',.9)
    a.s('M 20 58 Q 26 55 32 58 Q 35 60 39 59','#697E83',.8,.8);a.s('M 31 65 Q 41 67 47 63 M 53 42 Q 58 47 56 54','#8AA3A4',.75,.67)
    a.s('M 29 36 Q 41 29 54 30 M 69 27 Q 96 36 117 48 M 122 52 Q 151 57 175 57','#F0E8D9',1.1,.7)
    a.s('M 38 78 Q 57 84 75 82 M 110 77 Q 132 71 151 67','#E7E4D3',.8,.66)
    # Shape details: soft lateral ridges and subtle translucency, no
    # arbitrary scales on this gelatinous body.
    for x,y in [(76,40),(91,45),(109,50),(127,54),(145,57),(163,59)]:
        a.s(f'M {x} {y} Q {x+4} {y+4} {x+7} {y+5}','#8AA1A2',.55,.5)
    return a.done('Snailfish · translucent anatomical illustration')
def balloon():
    a=Art(104,140,'#D4DCD2','#F8F0D9','#496D7B')
    a.material('M 52 3 C 82 3 96 29 87 57 C 81 78 66 90 57 103 L 47 103 C 38 90 23 78 17 57 C 8 29 22 3 52 3 Z',
      'M 72 8 C 95 24 94 42 87 57 C 81 78 66 90 57 103 L 47 103 Q 62 88 69 68 Q 82 34 72 8 Z',
      'M 45 8 Q 23 16 22 45 Q 22 70 40 90 Q 33 64 37 39 Q 40 19 45 8 Z')
    a.p('M 52 5 Q 70 16 71 47 Q 72 76 56 102 L 50 102 Q 58 72 58 43 Q 57 20 52 5 Z','#E6E7D8',.72)
    for d in ['M 33 11 Q 12 51 47 98','M 49 7 Q 31 51 50 102','M 65 9 Q 88 52 56 100','M 79 20 Q 97 54 57 101']:a.s(d,'#849D9A',.65,.62)
    a.s('M 24 24 Q 40 11 52 14 M 20 41 Q 27 27 34 25','#FFFAE2',1.6,.68)
    a.p('M 46 100 H 58 L 59 106 H 45 Z','#546E77');a.s('M 46 105 L 37 121 M 58 105 L 67 121 M 52 106 V 120','#D1CBAA',.8,.92)
    a.material('M 36 119 L 65 119 71 124 71 136 36 136 Z','M 65 119 L 71 124 71 136 65 136 Z','M 36 119 H 65 L 67 122 H 36 Z','#A5A392')
    a.rect(39,124,7,6,'#526B70');a.rect(49,124,12,6,'#70898B');a.s('M 58 119 V 113 H 63','#ACBEB4',.8)
    return a.done('Weather balloon · layered envelope and payload')
def train():
    a=Art(250,85,'#819999','#DAE5D9','#243E4A')
    a.e(123,77,110,5,'#19343D',.74)
    # Generic passenger train, bevelled end and distinct metal planes.
    a.material('M 8 17 Q 10 11 19 11 H 204 Q 223 11 239 28 L 246 50 245 64 H 8 Z',
      'M 8 49 H 245 L 245 64 H 8 Z','M 13 15 H 203 Q 220 15 230 26 H 13 Z','#859EA1')
    a.p('M 8 47 H 245 V 53 H 8 Z','#D8D4B7');a.p('M 8 53 H 244 V 58 H 8 Z','#385966')
    a.p('M 205 16 Q 222 20 232 30 L 238 44 209 44 Z','#223B47');a.p('M 208 20 Q 220 23 226 31 L 212 31 Z','#B2CBC6',.55)
    a.p('M 238 45 L 245 50 245 59 237 58 Z','#596F74')
    a.e(239,49,2.5,2.5,'#F4E7B9');a.e(239,49,1,1,'#FCF4DB')
    for x in range(18,187,27):
        a.p(f'M {x} 24 Q {x} 21 {x+4} 21 H {x+16} Q {x+20} 21 {x+20} 24 V 41 H {x} Z','#284958')
        a.p(f'M {x+2} 23 H {x+18} V 28 L {x+2} 34 Z','#7FA1A8',.67)
        a.s(f'M {x} 43 H {x+20}','#C2D1C2',.55)
    for x in (65,149,193):
        a.s(f'M {x} 20 V 52 M {x+3} 20 V 52','#3C5B66',.6,.8);a.s(f'M {x+2} 35 H {x+4}','#D4DDD1',.55)
    a.p('M 13 63 H 239 L 234 69 H 16 Z','#284652')
    for x in (34,51,194,211):
        a.e(x,68,7.2,7.2,'#23343B');a.e(x,68,4.5,4.5,'#6A8385');a.e(x,68,1.6,1.6,'#A3B5AC')
    a.s('M 14 17 H 201 M 14 61 H 238 M 12 66 H 20 M 228 66 H 236','#A9C1B9',.7,.8)
    return a.done('Rail vehicle · layered passenger carriage')
# Existing source retrieval decides whether this typed family is relevant.
# These functions accept only explicit class matches; there is no broad
# fallback that converts arbitrary source nouns into a stock silhouette.
def family(name):
    t=name.casefold()
    if re.search(r'\b(?:snailfish)\b',t):return 'snailfish'
    if re.search(r'\b(?:titanic|ocean liner|passenger liner|cruise ship)\b',t):return 'liner'
    if re.search(r'\b(?:scuba diver|diver|scuba)\b',t):return 'diver'
    if re.search(r'\b(?:weather balloon)\b',t):return 'balloon'
    if re.search(r'\b(?:train|rail vehicle|passenger train)\b',t):return 'train'
    return None
def artwork(f,source=''):
    if f=='snailfish':return snailfish()
    if f=='liner':
        # Rich wreck study is intentionally limited to explicit wreck/deep
        # context; other ocean liners retain their existing intact art.
        if re.search(r'\b(?:resting|wreck|sunken|sank|seafloor|seabed|bottom|depth|meters)\b',source,re.I):return liner()
    if f=='diver':return diver()
    if f=='balloon':return balloon()
    if f=='train':return train()
    return None

def environment(kind,aspect,frame_y=0,frame_h=100):
    # World-specific form, unified material/depth language. Coordinates
    # are normalized then converted to the actual physical viewbox.
    # This is reusable environment art, not a scene/narration template.
    a=Art(100,100,'#213F4C')
    if kind=='water':
        a.p('M 0 0 H 100 V 100 H 0 Z','#123248')
        # Soft optically graded fill using translucent individually editable
        # curved bands. No discrete quantitative penetration claim.
        for i in range(15):
            y=i*6.2;c=mix('#3B7B8A','#071F34',i/14)
            a.p(f'M 0 {y} C 19 {y-2} 31 {y+2} 53 {y} S 78 {y-1} 100 {y+1} V 100 H 0 Z',c,.47 if i else .76)
        a.p('M 0 0 H 100 V 6 C 78 4 52 7 26 5 Q 12 4 0 6 Z','#9CC9C8',.25)
        for i in range(4):
            y=1.3+i*1.5;a.s(f'M 0 {y} C 13 {y-1.5} 25 {y+1.1} 40 {y} S 67 {y-1} 83 {y} T 100 {y-.4}','#B2DCDB',.33-i*.04,.8-i*.14)
        # Terrain physical contour descends to (53,92) — same coordinate
        # used by scalar terminal marker. Rock layers are painted planes.
        a.p('M 0 48 Q 11 50 19 60 L 27 66 33 73 Q 45 88 53 92 Q 60 89 69 76 L 83 62 Q 91 52 100 43 V 100 H 0 Z','#315361')
        a.p('M 0 54 L 13 58 18 65 27 70 32 79 43 89 53 92 45 98 36 96 24 88 13 81 0 77 Z','#274754')
        a.p('M 0 63 Q 14 65 25 81 L 40 91 53 92 42 100 H 0 Z','#1B3B49')
        a.p('M 100 44 L 88 55 80 63 71 75 60 87 53 92 64 96 77 88 88 76 100 69 Z','#294A58')
        a.p('M 100 63 L 90 70 82 81 71 90 57 95 65 100 H 100 Z','#1A3947')
        a.p('M 0 80 L 17 86 31 95 47 98 53 92 64 98 77 91 92 82 100 77 V 100 H 0 Z','#17313E',.83)
        a.s('M 0 48 Q 11 50 19 60 L 27 66 33 73 Q 45 88 53 92 Q 60 89 69 76 L 83 62 Q 91 52 100 43','#95B7B9',.78,.74)
        # Perspective strata follow the actual rock contour, not pattern grid.
        for path in ['M 0 57 L 11 61 19 68 29 75 33 83','M 3 66 L 13 71 23 81 33 86','M 14 83 L 24 89 34 94','M 32 76 L 40 85 47 90','M 59 93 L 70 83 79 72 90 64 100 56','M 71 91 L 81 83 90 73 100 68','M 53 98 L 66 96 74 92','M 90 54 L 96 50 100 49']:
            a.s(path,'#7C9FA4',.34,.48)
        # Sediment haze, restrained grain contours drawn natively.
        for i in range(6):
            y=15+i*10;a.s(f'M 5 {y} Q 26 {y-1.4} 43 {y+.4} T 78 {y} T 95 {y-.5}','#98C4C8',.19,.10)
        for x,y in [(12,72),(21,78),(35,88),(44,93),(60,94),(77,79),(84,70),(93,64)]:
            a.s(f'M {x} {y} L {x+2.5} {y+.6} {x+4} {y+1.9}','#9BB5B2',.23,.4)
    elif kind=='air':
        a.p('M 0 0 H 100 V 100 H 0 Z','#355C78')
        for i in range(13):
            y=i*7.7;c=mix('#23435E','#B2D0CF',i/12)
            a.p(f'M 0 {y} Q 28 {y-1.2} 52 {y} T 100 {y+.5} V 100 H 0 Z',c,.5)
        # Several soft cloud planes in atmospheric perspective. Only
        # environmental atmosphere, no fabricated weather measurements.
        for x,y,w in [(6,15,22),(64,25,27),(20,40,32),(72,47,20)]:
            a.p(f'M {x} {y+3} Q {x+w*.13} {y-2} {x+w*.29} {y+1} Q {x+w*.45} {y-5} {x+w*.62} {y} Q {x+w*.78} {y-2} {x+w} {y+3} Q {x+w*.44} {y+5} {x} {y+3} Z','#E0E9DF',.30)
            a.s(f'M {x+2} {y+3} Q {x+w*.45} {y+5} {x+w-1} {y+3}','#B7D0CF',.44,.5)
        a.p('M 0 76 L 12 69 28 75 42 55 58 70 74 59 100 78 V 100 H 0 Z','#4F7A82')
        a.p('M 0 82 L 12 69 18 81 28 75 37 88 42 55 49 73 58 70 65 84 74 59 83 76 100 78 V 100 H 0 Z','#3D6873')
        a.p('M 36 63 L 42 55 50 66 45 64 42 68 39 64 Z','#D4E3D9')
        a.p('M 68 64 L 74 59 83 69 78 67 74 71 72 65 Z','#D3DED3')
        a.p('M 0 90 L 18 80 34 91 58 76 76 87 90 78 100 85 V 100 H 0 Z','#2C525F')
        a.p('M 0 96 L 25 88 44 95 60 89 79 94 100 87 V 100 H 0 Z','#254755')
        for d in ['M 12 70 L 18 79 23 81','M 42 56 L 41 66 46 80','M 73 61 L 76 73 85 80','M 58 77 L 64 87 73 90']:a.s(d,'#A4BBB8',.32,.45)
    else:
        # Side-on tunnel corridor with roof/track plane and perspective
        # repeated support ribs, drawn as architectural native geometry.
        a.p('M 0 0 H 100 V 100 H 0 Z','#263A40')
        for i in range(9):
            y=i*8.8;a.p(f'M 0 {y} H 100 V 100 H 0 Z',mix('#394F52','#172C37',i/8),.24)
        a.p('M 0 0 H 100 V 21 Q 90 15 80 20 T 60 20 T 40 20 T 20 20 T 0 21 Z','#647A76')
        a.p('M 0 4 H 100 V 13 Q 83 10 68 15 T 32 14 T 0 15 Z','#84938C',.55)
        a.s('M 0 21 Q 10 15 20 20 T 40 20 T 60 20 T 80 20 T 100 21','#A5BAB3',.68,.72)
        for x in range(4,101,12):
            a.p(f'M {x} 20 L {x+2} 19 {x+3} 73 H {x} Z','#4A6469',.79)
        for x in range(4,101,12):
            a.s(f'M {x+2} 19 L {x+3} 73','#A2B4AC',.44,.55)
        for y in [31,43,56,68]:
            a.s(f'M 0 {y} H 100','#668082',.30,.35)
        for x in range(2,100,8):
            a.s(f'M {x} 34 L {x+2} 41 M {x+3} 45 L {x+5} 54 M {x+1} 59 L {x+3} 66','#819696',.20,.30)
        a.p('M 0 75 H 100 V 100 H 0 Z','#304A4D');a.p('M 0 83 H 100 V 95 H 0 Z','#273B42')
        for x in range(2,100,6):
            a.p(f'M {x} 79 H {x+2.8} L {x+4.1} 93 H {x+1.2} Z','#687C7C',.74)
        for x in range(2,100,6):
            a.s(f'M {x} 79 H {x+2.8}','#B4B7A5',.28,.55)
        a.p('M 0 77 H 100 V 80 H 0 Z','#637F85');a.p('M 0 87 H 100 V 90 H 0 Z','#516E78')
        a.s('M 0 77 H 100 M 0 87 H 100','#D0D3B8',.7,.96)
    # Convert x coordinates to physical aspect; no arbitrary stretching
    # of actors; this transformation belongs to the scenic plane only.
    # Full canvas material, retaining the original semantic terrain,
    # water surface and route coordinates within the composition. Extend
    # only closed scenic fills which reach the former edge; never scale
    # an actor, marker, axis, or guide. The first opaque plane covers the
    # entire stage, including the actual caption overlay position.
    def transform(raw,filled,base=False):
        out=[]
        for m in re.finditer(r'([MLHVCSQTZ])([^MLHVCSQTZ]*)',raw):
            op=m[1];vals=[float(x) for x in re.findall(r'[-+]?\d+(?:\.\d+)?',m[2])]
            def coord(v,i):
                if op=='H' or op not in ('V','Z') and i%2==0:return round(v*aspect,4)
                if filled and v==100:return 100
                if base and v==0:return 0
                return round(frame_y+v*frame_h/100,4)
            out.append(op+' '+' '.join(str(coord(v,i)) for i,v in enumerate(vals)))
        return ' '.join(out)
    return 'Scalar world · '+kind,(0,0,100*aspect,100),[(transform(d,f!='none',i==0),f,s,w,o) for i,(d,f,s,w,o) in enumerate(a.compact())]
