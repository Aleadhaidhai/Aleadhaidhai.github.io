#include "SceneReader.h"
#include "ProceduralMeshComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialInterface.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Misc/FileHelper.h"

namespace
{
    using FValues = TArray<TSharedPtr<FJsonValue>>;
    struct FStream
    {
        const uint8* Data = nullptr;
        int32 Count = 0;
        int32 Width = 0;
    };

    FVector ToUnreal(const FVector& V)
    {
        return FVector(-V.Z, V.X, V.Y);
    }

    uint32 Word(const uint8* P)
    {
        uint32 Value;
        FMemory::Memcpy(&Value, P, 4);
        return Value;
    }

    FVector Vec(const FStream& Stream, int32 I)
    {
        float V[3];
        FMemory::Memcpy(V, Stream.Data + 12 * I, 12);
        return FVector(V[0], V[1], V[2]);
    }
}

bool ReadWalkScene(const FString& File, UProceduralMeshComponent* Geometry, UMaterialInterface* Master)
{
    TArray<uint8> Bytes;
    if (!FFileHelper::LoadFileToArray(Bytes, *File) || Bytes.Num() < 28) return false;
    const uint8* P = Bytes.GetData();
    if (Word(P) != 0x46546C67 || Word(P+4) != 2 || Word(P+16) != 0x4E4F534A) return false;
    const int64 Header = Word(P+12);
    if (Header > Bytes.Num()-28 || Word(P+24+Header) != 0x004E4942) return false;
    const int64 Size = Word(P+20+Header);
    if (Size > Bytes.Num()-28-Header) return false;
    const uint8* Bin = P+28+Header;
    FUTF8ToTCHAR Converted(reinterpret_cast<const ANSICHAR*>(P+20), static_cast<int32>(Header));
    const FString Info(Converted.Length(), Converted.Get());
    TSharedPtr<FJsonObject> Doc;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Info), Doc) || !Doc) return false;
    const FValues& Access = Doc->GetArrayField(TEXT("accessors"));
    const FValues& Views = Doc->GetArrayField(TEXT("bufferViews"));
    const FValues& Materials = Doc->GetArrayField(TEXT("materials"));
    auto Stream = [&](int32 ID, bool bVector, FStream& S) -> bool
    {
        if (!Access.IsValidIndex(ID)) return false;
        auto A = Access[ID]->AsObject();
        const int32 ViewID = A->GetIntegerField(TEXT("bufferView"));
        if (!Views.IsValidIndex(ViewID)) return false;
        auto V = Views[ViewID]->AsObject();
        if (V->HasField(TEXT("byteStride")) || A->HasField(TEXT("sparse"))) return false;
        const int32 Type = A->GetIntegerField(TEXT("componentType"));
        if (bVector && (Type!=5126 || A->GetStringField(TEXT("type"))!=TEXT("VEC3"))) return false;
        if (!bVector && (Type!=5123 && Type!=5125)) return false;
        S.Count = A->GetIntegerField(TEXT("count"));
        S.Width = bVector ? 12 : (Type==5123 ? 2 : 4);
        int32 Offset=0, Local=0;
        V->TryGetNumberField(TEXT("byteOffset"),Offset);
        A->TryGetNumberField(TEXT("byteOffset"),Local);
        const int64 Length = int64(S.Count)*S.Width;
        const int64 Start = int64(Offset)+Local;
        if (S.Count<1 || Local<0 || Offset<0 || Local+Length>V->GetIntegerField(TEXT("byteLength")) || Start+Length>Size) return false;
        S.Data=Bin+Start;
        return true;
    };

    Geometry->ClearAllMeshSections();
    int32 Section=0;
    // The library export has flat nodes. Trees share meshes but have individual transforms.
    const FValues& Meshes = Doc->GetArrayField(TEXT("meshes"));
    for (const auto& Entry : Doc->GetArrayField(TEXT("nodes")))
    {
        const auto Node = Entry->AsObject();
        if (!Node->HasField(TEXT("mesh"))) continue;
        const int32 MeshIndex = Node->GetIntegerField(TEXT("mesh"));
        if (!Meshes.IsValidIndex(MeshIndex)) return false;
        const auto& Mesh = Meshes[MeshIndex];
        FVector Offset = FVector::ZeroVector;
        FVector Scale = FVector::OneVector;
        FQuat Rotation = FQuat::Identity;
        const FValues* Values = nullptr;
        if (Node->TryGetArrayField(TEXT("translation"), Values) && Values->Num() == 3)
            Offset = FVector((*Values)[0]->AsNumber(), (*Values)[1]->AsNumber(), (*Values)[2]->AsNumber());
        if (Node->TryGetArrayField(TEXT("scale"), Values) && Values->Num() == 3)
            Scale = FVector((*Values)[0]->AsNumber(), (*Values)[1]->AsNumber(), (*Values)[2]->AsNumber());
        if (Node->TryGetArrayField(TEXT("rotation"), Values) && Values->Num() == 4)
            Rotation = FQuat((*Values)[0]->AsNumber(), (*Values)[1]->AsNumber(), (*Values)[2]->AsNumber(), (*Values)[3]->AsNumber()).GetNormalized();
        for (const auto& Primitive : Mesh->AsObject()->GetArrayField(TEXT("primitives")))
        {
            auto Part=Primitive->AsObject();
            auto Attr=Part->GetObjectField(TEXT("attributes"));
            FStream Points, Normals, Indices;
            if (!Stream(Attr->GetIntegerField(TEXT("POSITION")),true,Points) ||
                !Stream(Attr->GetIntegerField(TEXT("NORMAL")),true,Normals) ||
                !Stream(Part->GetIntegerField(TEXT("indices")),false,Indices) ||
                Points.Count!=Normals.Count || Indices.Count%3!=0) return false;
            TArray<FVector> Vertices, Directions;
            TArray<int32> Triangles;
            Vertices.Reserve(Points.Count);
            Directions.Reserve(Points.Count);
            Triangles.Reserve(Indices.Count);
            for (int32 I=0;I<Points.Count;++I)
            {
                Vertices.Add(ToUnreal(Rotation.RotateVector(Vec(Points,I)*Scale) + Offset)*100.);
                Directions.Add(ToUnreal(Rotation.RotateVector(Vec(Normals,I)/Scale)).GetSafeNormal());
            }
            for (int32 I=0;I<Indices.Count;++I)
            {
                uint32 Value=0;
                FMemory::Memcpy(&Value,Indices.Data+I*Indices.Width,Indices.Width);
                if (Value>=uint32(Points.Count)) return false;
                Triangles.Add(int32(Value));
            }
            const int32 MaterialIndex=Part->GetIntegerField(TEXT("material"));
            if (!Materials.IsValidIndex(MaterialIndex)) return false;
            auto Mat=Materials[MaterialIndex]->AsObject();
            auto Pbr=Mat->GetObjectField(TEXT("pbrMetallicRoughness"));
            const auto& RGB=Pbr->GetArrayField(TEXT("baseColorFactor"));
            if (RGB.Num()<3) return false;
            const FLinearColor Tint(RGB[0]->AsNumber(),RGB[1]->AsNumber(),RGB[2]->AsNumber());
            const FString Name=Mat->GetStringField(TEXT("name"));
            UMaterialInstanceDynamic* MID=UMaterialInstanceDynamic::Create(Master,Geometry);
            MID->SetVectorParameterValue(TEXT("Tint"),Tint);
            MID->SetScalarParameterValue(TEXT("Rough"),Name==TEXT("Water") ? .09f : float(Pbr->GetNumberField(TEXT("roughnessFactor"))));
            MID->SetScalarParameterValue(TEXT("Metal"),Pbr->GetNumberField(TEXT("metallicFactor")));
            if (Name==TEXT("Glow")) MID->SetVectorParameterValue(TEXT("Glow"),Tint*12);
            Geometry->CreateMeshSection(Section,Vertices,Triangles,Directions,TArray<FVector2D>(),TArray<FColor>(),TArray<FProcMeshTangent>(),false);
            Geometry->SetMaterial(Section++,MID);
        }
    }
    return Section>0;
}
