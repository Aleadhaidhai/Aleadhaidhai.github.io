"""Run in Blender 4.3, or with the bpy 4.3 Python wheel. World in metres, Y up until export."""
import bpy, os, math, random, json
from pathlib import Path
from math import sin, cos, pi, tau
from mathutils import Vector
from collections import defaultdict

BASE = Path(__file__).resolve().parents[1]
OUT = BASE/'Native'/'Content'/'Scenes'
SOURCE = Path(os.getenv('BLEND_OUT', BASE/'art'))
SOURCE.mkdir(exist_ok=True, parents=True)
# Do not ship a workstation's file browser history in the public .blend files.
for screen in bpy.data.screens:
    for area in screen.areas:
        for space in area.spaces:
            if space.type=='FILE_BROWSER' and space.params:
                space.params.directory=b'/'*512  # Clear trailing bytes in the fixed-size buffer.
                space.params.directory=b'//'
            if space.type=='VIEW_3D':
                space.region_3d.view_distance=116
                space.region_3d.view_location=(0,0,6)
                space.shading.color_type='MATERIAL'
                space.overlay.show_floor=False
rng = random.Random(1958)
U = rng.uniform
palette = dict(
    Limestone='e4d8c5', Pearl='f6f0e6', Concrete='b2ab9d', Shadow='44454a', Zinc='768185',
    Bronze='b79b61', Copper='a66443', Charcoal='303e47', Brick='bc5632', Fired='d87540',
    Umber='896042', Bark='574738', Ash='968779', Biscuit='dbb289', Ruby='a63629',
    Glass='42697c', SkyGlass='80a7bb', Blue='346082', DarkPane='233f51', Glow='ffd594',
    Paving='cfbfa6', Tile='b4b3a9', Walk='b8aca0', Grass='879e4d', Turf='54804d',
    Water='398587', Green='397141', LightGreen='91ad46', Spring='639442', Fir='2e5945',
    Blossom='f5bfd0', Rose='ee95af', Amber='f1b644', Rail='556369', Wood='a56135',
    Teal='1c615e', Slate='414e58', Ball='ba6945', Line='edece0', TurfDark='3e6234')
font = bpy.data.fonts.load(os.environ.get('CAMPUS_FONT',r'C:\Windows\Fonts\simkai.ttf'))
boxfaces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2),(1,2,6,5),(0,4,7,3)]
boxcorners=[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]

def place(x=0,z=0,yaw=0,part='Campus'):
    global ox,oz,c,s,group
    ox,oz,c,s,group=x,z,cos(yaw),sin(yaw),part

def world(x,y,z):
    return (ox+x*c+z*s,y,oz+z*c-x*s)

def mesh(m, xyz, faces):
    vs,fs=batches[group,m]
    n=len(vs)
    vs.extend((x,-z,y) for x,y,z in (world(*p) for p in xyz))
    fs.extend(tuple(i+n for i in f) for f in faces)

def box(m,x,y,z,w,h,d,a=0):
    ca,sa=cos(a),sin(a)
    mesh(m,[(x+(i*w*ca+k*d*sa)/2,y+j*h/2,z+(k*d*ca-i*w*sa)/2) for i,j,k in boxcorners],boxfaces)

def beam(m,A,B,r=.05,end=None,n=7):
    A,B=Vector(A),Vector(B)
    if end is None: end=r
    t=(B-A).normalized()
    l=t.orthogonal().normalized()
    v=t.cross(l)
    vs=[p+(l*cos(tau*j/n)+v*sin(tau*j/n))*radius for p,radius in [(A,r),(B,end)] for j in range(n)]
    fs=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh(m,vs,fs+[tuple(reversed(range(n))),tuple(range(n,n*2))])

def oval(m,x,y,z,w,d,h,n=40):
    vs=[(x+w*cos(tau*j/n),yy,z-d*sin(tau*j/n)) for yy in (y-h,y) for j in range(n)]
    mesh(m,vs,[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]+[tuple(range(n,2*n)),tuple(reversed(range(n)))])

def blob(m,x,y,z,w,h,d,n=7):
    vs=[(x,y-h,z)]
    for a,f in [(-.47,.86),(.38,.94)]:
        for i in range(n):
            b=(i+a*.53)*tau/n
            vs.append((x+w*cos(b)*f*U(.82,1.18),y+h*(a+U(-.17,.17)),z-d*sin(b)*f*U(.82,1.18)))
    vs.append((x,y+h,z))
    fs=[]
    for i in range(n):
        p,q=i+1,(i+1)%n+1
        fs.extend([(0,q,p),(p,q,q+n),(p,q+n,p+n),(p+n,q+n,2*n+1)])
    mesh(m,vs,fs)

def text(t,x,y,z,w,h,mat='Bronze'):
    cu=bpy.data.curves.new('inscription','FONT')
    cu.body=t
    cu.font=font
    cu.align_x=cu.align_y='CENTER'
    cu.resolution_u=3
    obj=bpy.data.objects.new('type',cu)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    g=obj.to_mesh()
    vs=[v.co for v in g.vertices]
    if vs:
        l,b=[min(v[k] for v in vs) for k in (0,1)]
        r,u=[max(v[k] for v in vs) for k in (0,1)]
        mesh(mat,[(x+w*((v.x-l)/(r-l)-.5),y+h*((v.y-b)/(u-b)-.5),z) for v in vs],[tuple(p.vertices) for p in g.polygons])
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.curves.remove(cu)

def obstacle(x,z,w,d):
    X,_,Z=world(x,0,z)
    walls.append([round(v,2) for v in (X,Z,abs(w*c)+abs(d*s),abs(d*c)+abs(w*s))])

def window(x,y,z,w,h,m='Glass',n=2):
    box(m,x,y,z,w,h,.13)
    for i in range(n+1): box('Charcoal',x+w*(i/n-.5),y,z+.081,.065,h,.073)
    box('Zinc',x,y+h*.22,z+.082,w,.07,.07)
    box('Concrete',x,y-h/2,z+.055,w+.16,.105,.27)

def arch(x,y,z,r,mat,thick):
    for i in range(24):
        a,b=pi*i/24,pi*(i+1)/24
        beam(mat,(x+cos(a)*r,y+sin(a)*r,z),(x+cos(b)*r,y+sin(b)*r,z),thick,n=6)

def stairs(w,h,z):
    n=max(1,round(h/.16))
    for i in range(n): box('Concrete',0,(i+1)*h/(2*n),z+(n-i)*.32,w,(i+1)*h/n,.33)
    for x in (-w/2,0,w/2):
        beam('Zinc',(x,.85,z+n*.32),(x,h+.85,z),.055)
        for j in range(0,n+1,4):beam('Zinc',(x,j*h/n,z+(n-j)*.32),(x,j*h/n+.85,z+(n-j)*.32),.032)

def side_windows(w,d,levels,m='Glass',dy=3.8):
    for sign in (-1,1):
        for i in range(levels):
            y=i*dy+dy*.55
            for j in range(int(d/3.2)):
                z=-1.65-3.2*j
                box(m,sign*(w/2+.034),y,z,.1,dy*.59,2.05)
                box('Zinc',sign*(w/2+.1),y,z,.08,dy*.6,.085)
            box('Limestone',sign*(w/2+.11),y-dy*.3,-d/2,.26,.14,d)

def east():
    place(0,-35,0,'East_Library')
    obstacle(0,-10,59,23)
    box('Limestone',0,11.65,-11,59,23.3,22)
    side_windows(59,22,6)
    box('Concrete',0,23.4,-10,60,.5,23)
    box('Zinc',0,24,-10,24,1,9)
    box('DarkPane',0,11.5,.1,17,23,.4)
    for k in range(-6,7):box('Zinc',k*1.32,11.5,.36,.1,23,.1)
    for k in range(13):box('Charcoal',0,k*1.8,.37,16.9,.095,.15)
    for sign in (-1,1):
        box('Brick',sign*9.95,12.18,.53,5.65,24.36,1.35)
        box('Fired',sign*9.95,12.18,1.21,5.58,24.36,.095)
        box('DarkPane',sign*9.5,11.55,1.28,.57,19.4,.12)
        for j in range(5):box('Brick',sign*9.5,4.9+j*3.6,1.37,.61,.95,.14)
        box('Brick',sign*21.05,11.17,.1,15.6,22.34,.95)
        box('Biscuit',sign*21.05,11.25,.61,13.85,20.7,.11)
        for i in range(6):
            for j in range(4):
                window(sign*(16.3+j*3.17),1.97+i*3.62,.72,2.63,2.64,'Glass' if i<4 else 'SkyGlass',3)
            box('Limestone',sign*21,3.55+i*3.62,.79,13.6,.17,.36)
        for k in range(3):
            box('Pearl',sign*(6.4+k*.58),6.25+k*.25,1.43+k*.6,.58,12.5+k*.5,1.6)
            box('Limestone',0,12.5+k*.5,1.43+k*.6,13.34+k*1.15,.54,1.6)
    box('Zinc',0,21,.66,14.2,4.4,.52)
    for i in range(9): box('Pearl',(i-4)*1.56,21,.95,1.54,4.34,.1)
    text('图 书 馆',0,21,1.05,7.8,1.55,'Umber')
    box('Concrete',0,1.62,1.2,12,3.24,2)
    stairs(11.8,3.23,2.1)
    obstacle(0,4.4,15.9,5.4)

def west():
    place(-2,-35,0,'West_Library')
    obstacle(-9,-11,25,24)
    obstacle(12,-8,25,17)
    box('Umber',-9,22,-12,24,44,20)
    box('Umber',-9,45,-12,13,6,15)
    for k in range(13):
        for j in range(6):
            x=-18.7+j*3.88
            box('SkyGlass',x,2.2+k*3.13,-1.92,2,1.63,.15)
            box('Pearl',x,2.2+k*3.13,-1.82,.085,1.64,.06)
            box('Limestone',x,1.39+k*3.13,-1.84,2.1,.12,.16)
    for j in range(5):
        x=-17+j*4
        box('Umber',x,21,-1,1.55,35,2.3)
        box('Pearl',x,40,.1,4,3.2,.48)
        box('Glass',x,39.58,.36,1.65,1.65,.06)
        arch(x,40.37,.42,.83,'Glass',.115)
    for sign in [-1,1]:
        x=-9+sign*10.85
        box('Umber',x,23,-3,3.4,46,5)
        for k in range(12):
            for j in range(5): box('DarkPane',-9+sign*12.58,4+k*3.39,-3-j*4,.12,1.75,2.6)
    pts=[(-9,50),(-6,47),(-6,45),(-9,43),(-12,45),(-12,47),(-9,50)]
    for a,b in zip(pts,pts[1:]):beam('Pearl',(a[0],a[1],-.8),(b[0],b[1],-.8),.43)
    beam('Bronze',(-9,45,-.8),(-9,51,-.8),.15)
    box('Umber',12,6,-9,25,12,18)
    for k in range(3):
        for j in range(4):window(14.6+j*2.54,2.15+k*3.6,.06,1.92,2.76,'DarkPane')
    box('Pearl',7,4,.16,9,8,.43)
    window(7,3.6,.42,8,7,'DarkPane',6)
    arch(7,3.3,.65,3.7,'Zinc',.12)
    box('Limestone',7,11.9,.18,9.2,2.68,.51)
    text('图 书 馆',7,11.95,.47,7.4,1.59,'Umber')
    beam('Umber',(1,.1,-1.25),(1,11.52,-1.25),2.35,n=24)
    beam('Limestone',(1,11.5,-1.25),(1,11.89,-1.25),2.46,n=24)

def high():
    place(0,-34,0,'Gaoxin_Library')
    obstacle(0,-11,48,23)
    box('DarkPane',0,28,-15,47.6,56,18)
    for i in range(13):
        for j in range(16):
            x=j*3-22.5
            recessed=abs(x)<9 and i<10
            z=-5.94 if recessed else 0
            col='DarkPane' if recessed and i<6 else ('Glass' if recessed else 'SkyGlass')
            box(col,x,i*4.3+2.14,z-.16,2.985,4.28,.4)
            box('Zinc',x-1.47,i*4.3+2.14,z+.105,.086,4.3,.13)
            for y in (0,1.43,2.86):
                box('Zinc',x,i*4.3+y,z+.11,3,.086,.12)
    for sign in (-1,1):
        box('Glass',sign*16.5,27.8,-3.17,14.93,55.6,5.85)
        for k in range(39):box('Zinc',sign*23.98,k*1.43,-12,.15,.1,24)
        for j in range(9):box('Zinc',sign*23.99,28,-j*3,.13,56,.087)
        box('Pearl',sign*9.03,21.5,.24,.35,43,.37)
        for j in range(5):box('Limestone',0,24+j*3.8,-4.5,18,.31,2.9)
    for j in (-1,0,1):
        x=j*5
        obstacle(x,15,.18,.18)
        beam('Zinc',(x,0,15),(x,20-abs(j),15),.135,.07)
        for k in range(10):
            box('Ruby' if j==0 else 'Blue',x+.2+k*.37,18-abs(j)-.12*sin(k*.6),15+.27*sin(k*.7),.43,2.22,.09,.42*cos(k*.7))
    box('Charcoal',0,8,.22,18,2.77,.23)
    window(0,3.15,.2,18,6.2,'DarkPane',10)
    text('U S T C',16,53.5,.34,9,2.65,'Pearl')
    text('图  书  馆',0,8,.41,11,1.82)

def hall(x,z,name,kind,k):
    # Buildings on the east and west edges face the central walk.
    place(x,z,-pi/2 if x>0 else pi/2,kind)
    gym=kind=='Gym'
    dorm=kind=='Residence'
    w,d=(36,19) if dorm else ((43,24) if gym else (34,18))
    level=([6,6,10][k] if dorm else 3)
    h=level*3.35
    wall=['Biscuit','Ash','Limestone'][k]
    trim=['Brick','Umber','Zinc'][k]
    obstacle(0,-d/2+.7,w,d+1.5)
    box(wall,0,h/2,-d/2,w,h,d)
    box('Concrete',0,.47,-d/2,w+.33,.94,d+.3)
    box('Pearl',0,h,-d/2,w+1,.46,d+.85)
    if gym:
        for i in range(23):
            a,b=pi*i/23,pi*(i+1)/23
            p,q=(22.5*cos(a),h+6*sin(a)),(22.5*cos(b),h+6*sin(b))
            mesh('Zinc',[(p[0],p[1],-d-1),(p[0],p[1],1.2),(q[0],q[1],1.2),(q[0],q[1],-d-1)],[(0,1,2,3)])
            for Z in (1.18,-d-1):
                mesh('SkyGlass',[(p[0],p[1],Z),(q[0],q[1],Z),(0,h-.05,Z)],[(0,1,2) if Z>0 else (2,1,0)])
                beam('Pearl',(p[0],p[1],Z),(q[0],q[1],Z),.21)
                beam('Pearl',(p[0],p[1],Z),(p[0],h,Z),.065)
            beam('Zinc',(p[0],p[1],-d-1),(p[0],p[1],1.2),.12)
        for j in range(10):
            x1=(j-4.5)*4.2
            window(x1,5,.15,4.05,8.6,'Glass',3)
            box('Pearl',x1-2,5,.5,.35,10,.9)
        # Paired hoops, court paint and backboards.
        box('Ball',0,.079,13,28,.028,14)
        for i in [-1,1]:
            obstacle(i*14.6,13,.2,.2)
            box('Line',0,.097,13+i*6.8,27.5,.01,.085)
            box('Line',i*13.7,.097,13,.085,.01,13.6)
            box('Turf',i*10.8,.098,13,5.6,.012,4.6)
            beam('Teal',(i*14.6,0,13),(i*14.6,3.2,13),.106)
            beam('Teal',(i*14.6,3,13),(i*13,3.45,13),.1)
            box('Pearl',i*13,3.55,13,.1,1.1,1.82)
            for j in range(12):
                a,b=j*pi/6,(j+1)*pi/6
                beam('Ruby',(i*12.68+cos(a)*.24,3.13,13+sin(a)*.24),(i*12.68+cos(b)*.24,3.13,13+sin(b)*.24),.023,n=4)
        box('Line',0,.099,13,.086,.011,13.67)
        for j in range(32):
            a,b=j*pi/16,(j+1)*pi/16
            beam('Line',(cos(a)*1.85,.1,13+sin(a)*1.85),(cos(b)*1.85,.1,13+sin(b)*1.85),.046,n=4)
        side_windows(w,d,2,'SkyGlass',4.8)
    else:
        for i in range(level):
            y=1.78+i*3.35
            for j in range(10):
                x1=(j-4.5)*(w-.6)/10
                if not i and abs(x1)<3.8:continue
                window(x1,y,.12,2.48 if dorm else 2.91,2.26,rng.choice(['Glass','SkyGlass','DarkPane']) if dorm else 'Glass',2)
                if dorm:
                    box(trim,x1,y-1.34,.62,3.45,.22,1.35)
                    box('Pearl',x1-1.63,y,.68,.14,3.3,1.18)
                    box('Charcoal',x1,y-.35,1.24,3.4,.08,.08)
                    for b in range(6):box('Rail',x1-1.4+b*.56,y-.78,1.24,.046,.91,.055)
                    if rng.random()<.34:box(rng.choice(['Teal','Pearl','Blue','Rose']),x1,y-.66,1.3,1.25,.76,.035)
                elif i==0:
                    for a in range(5):box('Ruby' if a%2==0 else 'Limestone',x1-1.24+a*.62,3.03,.79,.63,.21,1.4)
            box('Pearl',0,y+1.49,.22,w+.45,.2,.59)
        side_windows(w,d,level,'DarkPane',3.35)
        for i in [-1,1]:box(trim,i*(w/2-.23),h/2,.47,.73,h,1.22)
        for x1 in range(-12,15,6):
            box('Zinc',x1,h+.5,-5,3.8,1.1,2.5)
    window(0,1.71,1.53,6.5,3.42,'DarkPane',6)
    box('Limestone',0,3.54,1.78,11.6,.33,4.4)
    for i in [-1,1]:box('Ash',i*4.67,1.76,3.22,.42,3.5,.44)
    box('Teal' if gym else trim,0,4.29,3.51,11.2,1.36,.29)
    text(name,0,4.29,3.68,min(len(name)*1.24,9.5),.84,'Pearl')
    obstacle(0,2.45,10.3,2.9)
    if not gym:
        for j in [-1,1]:
            for i in range(4): bike(j*(7+i*1.7),5.2)

def bike(x,z):
    obstacle(x,z,.34,1.63)
    m=rng.choice(['Teal','Amber','Blue','Ruby'])
    for i in [-.55,.55]:
        for j in range(12):
            a,b=j*tau/12,(j+1)*tau/12
            beam('Charcoal',(x,.39+.33*sin(a),z+i+.33*cos(a)),(x,.39+.33*sin(b),z+i+.33*cos(b)),.024,n=4)
        beam(m,(x,.39,z+i),(x,.84,z+i*.5),.035,n=4)
        beam(m,(x,.39,z+i),(x,.36,z),.031,n=4)
        beam(m,(x,.36,z),(x,.84,z+i*.5),.029,n=4)
    beam('Charcoal',(x-.29,.95,z+.28),(x+.29,.95,z+.28),.036)
    box('Charcoal',x,.91,z-.29,.17,.09,.29)

def gate():
    place(0,41,pi,'Gate')
    for i in (-1,1):
        box('Ash',i*16,1.52,0,14,3.04,2.23)
        box('Limestone',i*16,3.18,0,14.35,.34,2.4)
        box('Concrete',i*8,3.7,0,1.1,7.4,2.6)
        obstacle(i*15,0,16,3)
    box('Charcoal',0,7.12,0,27,1.98,2.55)
    box('Limestone',0,8.16,0,28,.33,3.4)
    text('中国科学技术大学',0,7.1,1.31,14,1.37,'Bronze')
    place(0,41,0,'Gate')
    text('中国科学技术大学',0,7.1,1.31,14,1.37,'Bronze')

def lamps(x,z):
    obstacle(x,z,.24,.24)
    beam('Charcoal',(x,0,z),(x,4.3,z),.11,.059)
    beam('Charcoal',(x,0,z),(x,.62,z),.16,.14)
    beam('Glow',(x,4.13,z),(x,4.65,z),.14,.31)
    beam('Charcoal',(x,4.66,z),(x,4.95,z),.38,.028)
    for i in (-1,1):beam('Charcoal',(x+i*.14,4.1,z),(x+i*.32,4.65,z),.023)

def bench(x,z):
    obstacle(x,z,2.26,.66)
    for i in [-.86,.86]:
        box('Charcoal',x+i,.27,z,.1,.54,.53)
        box('Charcoal',x+i,.71,z-.27,.065,.66,.07)
    for j in range(4):box('Wood',x,.58,z-.18+j*.13,2.28,.073,.113)
    for j in range(3):box('Wood',x,.73+j*.13,z-.27,2.28,.111,.075)

def pavilion():
    place(16,2,0,'Pavilion')
    oval('Limestone',0,.28,0,4.4,4.4,.23,8)
    for j in range(8):
        a,b=j*pi/4,(j+1)*pi/4
        obstacle(3*cos(a),3*sin(a),.36,.36)
        beam('Copper',(3*cos(a),.21,3*sin(a)),(3*cos(a),4,3*sin(a)),.18)
        for k in range(2):
            r1,y1=[(4.65,4.1),(2.5,4.64)][k]
            r2,y2=[(2.5,4.64),(.18,6.8)][k]
            p=[(r1*cos(a),y1,r1*sin(a)),(r1*cos(b),y1,r1*sin(b)),(r2*cos(b),y2,r2*sin(b)),(r2*cos(a),y2,r2*sin(a))]
            mesh('Slate',p,[(0,3,2,1),(0,1,2,3)])
            beam('Zinc',p[0],p[3],.095)
            beam('Copper',p[0],p[1],.11)
    beam('Bronze',(0,6.4,0),(0,7.47,0),.29,.025)

def tree(x,z,h,pink=False):
    place(x,z,0,'Grove')
    trees.append([round(x,2),round(z,2),round(h,2),int(pink)])
    lean=U(-.42,.42)
    beam('Bark',(0,0,0),(lean,h*.65,0),h*.022,h*.009)
    for i in range(6):
        a=i*tau/6+U(-.23,.23)
        length=h*U(.16,.28)
        x1,z1=cos(a)*length,sin(a)*length
        y=h*U(.53,.79)
        mid=(x1*.47,h*U(.45,.57),z1*.47)
        beam('Bark',(lean*.52,h*.32,0),mid,h*.014,h*.009,n=5)
        beam('Bark',mid,(x1,y,z1),h*.009,.021,n=5)
        mat=rng.choice(['Rose','Blossom'] if pink else ['Spring','Green','LightGreen','Green'])
        blob(mat,x1,y,z1,h*.195,h*.204,h*.19)
    blob('Blossom' if pink else 'Spring',0,h*.805,0,h*.27,h*.23,h*.28)

def landscape(k):
    place(part='Ground')
    box('Grass',0,-.51,0,420,1,420)
    box('Tile',0,.005,0,103,.03,98)
    for i in [-1,1]:
        box('Walk',0,.024,22*i,104,.015,6.1)
        box('Paving',i*29,.028,0,5.9,.023,93)
        box('Grass',i*34,.035,30,3.5,.035,23)
        box('Grass',i*30,.029,-31,4,.012,9)
        box('Grass',i*14.5,.026,34,23,.021,16)
        box('Grass',i*14.5,.026,-30,22,.02,8)
        box('Paving',0,.041,i*31,9,.022,26)
        for a in [-1,1]:
            for z in [18,26,38]:
                lamps(5.25*i,z*a)
            for z in [2,15]:
                lamps(26.5*i,z*a)
        bench(i*8,18.3)
        bench(i*18,18.3)
        bench(i*14,-18.4)
    if k==2:
        for i in [-1,1]:
            box('Grass',i*15,.07,0,20,.08,36)
            box('Turf',i*15,.12,0,17,.06,32)
            for j in range(-7,8):
                box('Limestone',i*15,.16,j*2,.19,.02,1.35)
        gate()
    else:
        for x,z,w,d in lakes:
            oval('Concrete',x,.121,z,w+.46,d+.46,.092,72)
            oval('Water',x,.144,z,w,d,.053,72)
            for j in range(73):
                a,b=j*tau/72,(j+1)*tau/72
                beam('Limestone',(x+(w+.15)*cos(a),.15,z+(d+.15)*sin(a)),(x+(w+.15)*cos(b),.15,z+(d+.15)*sin(b)),.13,n=5)
        if k==0:
            for x in (-1.67,1.67):
                obstacle(x,0,.18,20)
                for z in range(-10,11,2):box('Limestone',x,.57,z,.21,1.09,.21)
                for y in (.52,.98):box('Limestone',x,y,0,.16,.12,20)
        if k==1:pavilion()
    for sign in [-1,1]:
        for x in [8,15.3,22.3]:
            for z in [28.7,38.7,-28.8]:
                tree(x*sign,z,U(6.1,9.3),k==0 and (z>25 or x==22.3))
        for z in [-42,-31,-19,18,32,43]:
            tree(33.6*sign,z,U(6,10),k==0 and z in (-19,18))
        if k==2:
            for z in range(-14,15,7):tree(19*sign,z,U(6.5,9.4))
        else:
            for z in [-14,13]:tree(23*sign,z,U(6.7,8.8),k==0)
    for i in range(46):
        a=i*tau/46
        tree(cos(a)*U(56,70),sin(a)*U(53,69),U(8,17))
    place(part='Understory')
    for i in range(280):
        x=rng.choice([-1,1])*U(6,25)
        z=rng.choice([-1,1])*U(26.3,32.2)
        blob(rng.choice(['TurfDark','Green','Spring']),x,.34,z,U(.46,1.04),U(.29,.74),U(.46,.89),5)
    for i in range(42):
        x=U(-110,110)
        z=U(75,125)*rng.choice([-1,1])
        h=U(9,34)
        box('Concrete',x,h/2,z,U(11,24),h,17)
        for j in range(int(h/3)):box('Zinc',x,2+j*3,z-math.copysign(8.56,z),10,.81,.18)

def save(slug):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    mats={}
    for (g,m),(vs,fs) in batches.items():
        if not vs:continue
        if m not in mats:
            mat=bpy.data.materials.new(m)
            rgb=bytes.fromhex(palette[m])
            mat.diffuse_color=[(v/255)**2.2 for v in rgb]+[1]
            mat.metallic=.24 if m in ('Zinc','Bronze','Glass','SkyGlass','DarkPane','Water') else .03
            mat.roughness=.24 if mat.metallic>.1 else .78
            mat.use_backface_culling=True
            mats[m]=mat
        data=bpy.data.meshes.new(g+'_'+m)
        data.from_pydata(vs,[],fs)
        data.validate()
        data.update()
        ob=bpy.data.objects.new(g+'_'+m,data)
        bpy.context.collection.objects.link(ob)
        ob.data.materials.append(mats[m])
    bpy.context.scene.render.engine='CYCLES'
    bpy.context.scene.world.color=(.53,.68,.78)
    bpy.ops.object.light_add(type='SUN', location=(0,0,45),rotation=(.52,-.55,-.31))
    bpy.context.object.data.energy=2.5
    bpy.ops.object.camera_add(location=(-9,-23,3.2))
    cam=bpy.context.object
    cam.rotation_euler=(Vector((0,34,10))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=27
    bpy.context.scene.camera=cam
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(slug+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(slug+'.glb')), export_format='GLB', export_yup=True,export_apply=True,export_texcoords=False,export_normals=True,export_materials='EXPORT',export_cameras=False,export_lights=False)
    for m in mats.values():bpy.data.materials.remove(m)
    for m in list(bpy.data.meshes):
        if m.users==0:bpy.data.meshes.remove(m)

tour=[]
for k,slug in enumerate(['east','west','gaoxin']):
    batches=defaultdict(lambda:([],[]))
    walls,trees=[],[]
    lakes=[[ -13.4,0,11.6,16],[13.4,0,11.6,16]] if k==0 else ([[-4,0,19,15]] if k==1 else [])
    landscape(k)
    [east,west,high][k]()
    food=['208 食堂','西苑餐厅','学生食堂 A 区'][k]
    dorm=['东区学生公寓','西区学生公寓','高新学生公寓'][k]
    gym=['羽毛球馆','西区体育馆','高新体育馆'][k]
    hall(46,-16,food,'Dining',k)
    hall(46,24,dorm,'Residence',k)
    hall(-51,0,gym,'Gym',k)
    label=['东校区','西校区','高新校区'][k]
    # Each record is name, category, X, Z, facing yaw, inscription.
    stops=[
        [['眼镜湖','lake',0,16,0,'两片水面夹着一条窄路。走到湖心，两边都是天空。'],
         ['也西湖','lake',16,3,-1.57,'在湖边小亭下停一会儿，等风把水面上的楼影吹散。'],
         ['复兴路校门','gate',0,36,3.14,'穿过校门，顺着草坪中央的小径，就能望见图书馆。']][k],
        [['东区图书馆','book',0,-23,0,'六层的东区馆在 2013 年初启用。抬头能看到深深嵌进橙色楼面的门廊。'],
         ['西区图书馆','book',4,-24,0,'西区馆在 1997 年启用。站在广场上，找找塔顶白色的几何冠饰。'],
         ['高新校区图书馆','book',0,-16,0,'十三层的高新馆于 2021 年底启用，玻璃幕墙里藏着一方天空。']][k],
        [food,'food',36,-16,1.57,['饭点的 208，排在哪一队往往取决于室友先去了哪儿。','从西苑餐厅出来，绕到湖边走一圈再去自习。','下课铃一响，去 A 区找一扇喜欢的窗口。'][k]],
        [dorm,'home',36,24,1.57,'阳台晾着衣服，楼下停着自行车。傍晚的校园从这里慢慢热闹起来。'],
        [gym,'ball',-34,0,-1.57,'站在中线，两边的篮筐一样远。天要黑了，再投最后一个球。']
    ]
    tour.append(dict(id=slug,name=label,spawn=[[0,25],[16,22],[0,29]][k],stops=stops,trees=trees,lakes=lakes,walls=walls))
    save(slug)
(OUT/'tour.json').write_text(json.dumps(tour,ensure_ascii=False,indent=1),encoding='utf8')
